"""Focused maintenance regressions. Run from the inner app directory."""
import copy
import io
import json
import sys
import unittest
from http.cookies import SimpleCookie
from pathlib import Path
from urllib.parse import urlparse
from wsgiref.util import setup_testing_defaults
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from v2_core import TrialsApp

class Clock:
    def __init__(self):self.t=1800000000.0
    def __call__(self):return self.t
    def advance(self,n):self.t+=n

class Client:
    def __init__(self,app):
        self.app=app;self.cookies={};self.csrf=''
        self.get('/api/state?view=audience')
    def call(self,method,path,data=None):
        env={};setup_testing_defaults(env)
        parsed=urlparse(path);env['PATH_INFO']=parsed.path;env['QUERY_STRING']=parsed.query
        env['REQUEST_METHOD']=method;env['REMOTE_ADDR']='127.0.0.1'
        env['HTTP_COOKIE']='; '.join(k+'='+v for k,v in self.cookies.items())
        env['HTTP_ORIGIN']=self.app.base;env['HTTP_X_CSRF_TOKEN']=self.csrf
        raw=json.dumps(data).encode() if data is not None else b''
        env['CONTENT_LENGTH']=str(len(raw));env['wsgi.input']=io.BytesIO(raw)
        result={}
        def start(status,headers):result.update(status=int(status.split()[0]),headers=headers)
        body=b''.join(self.app(env,start))
        for k,v in result['headers']:
            if k.lower()=='set-cookie':
                c=SimpleCookie();c.load(v)
                for name,m in c.items():
                    if m['max-age']=='0':self.cookies.pop(name,None)
                    else:self.cookies[name]=m.value
        try:obj=json.loads(body)
        except ValueError:obj=body.decode(errors='replace')
        if isinstance(obj,dict) and 'csrf' in obj:self.csrf=obj['csrf']
        return result['status'],obj
    def get(self,path):return self.call('GET',path)
    def post(self,path,data):return self.call('POST',path,data)
    def login(self):
        assert self.post('/api/login',{'password':'test-host-password'})[0]==200
        return self
    def host(self,op,**d):
        return self.post('/api/host',{'round_id':self.app.round['id'],'op':op,**d})
    def claim(self,role):
        path='/team' if role=='team' else '/judge/'+role[-1]
        status,_=self.get(path+'?access='+self.app.codes[role]);assert status==303
        return self
    def chat(self,text='Tell me more.',request_id='maintenance-test'):
        return self.post('/api/chat',{'round_id':self.app.round['id'],'text':text,'request_id':request_id})

class Tests(unittest.TestCase):
    def setUp(self):
        self.clock=Clock()
        self.app=TrialsApp({'HOST_PASSWORD':'test-host-password','PUBLIC_URL':'http://localhost:8000'},clock=self.clock)
        self.h=Client(self.app).login()
        self.team=Client(self.app).claim('team')
    def start(self):
        self.assertEqual(self.h.host('prepare',case_id=1,team='QA Team')[0],200)
        self.assertEqual(self.h.host('prompt_mode',mode='automatic')[0],200)
        self.assertEqual(self.h.host('start')[0],200)
    def config(self,**kw):
        c=copy.deepcopy(self.app.config);c.update(kw);return self.h.host('config',**c)
    def test_limit_rejection_is_atomic(self):
        self.assertEqual(self.h.host('prompt_set',remaining=0,expected_used=0)[0],200)
        before=copy.deepcopy(self.app.config)
        self.assertEqual(self.config(max_prompts=2,duration=60)[0],409)
        self.assertEqual(self.app.config,before)
        self.assertEqual(self.app.round['max_prompts'],6)
        self.assertEqual(self.app.round['used'],6)
    def test_valid_limit_preserves_used(self):
        self.assertEqual(self.h.host('prompt_adjust',delta=-1,expected_used=0)[0],200)
        self.assertEqual(self.config(max_prompts=2)[0],200)
        self.assertEqual(self.app.round['used'],1)
        self.assertEqual(self.app.round['max_prompts']-self.app.round['used'],1)
        self.assertEqual(self.config(max_prompts=1)[0],200)
        self.assertEqual(self.app.round['used'],1)
    def test_pending_blocks_host_and_team_lifelines(self):
        self.start();self.h.host('manual',enabled=True)
        self.assertEqual(self.team.chat()[0],200)
        held=self.app.time_left();pending=copy.deepcopy(self.app.round['pending'])
        for name in ('audience','friend','toolkit'):
            self.assertEqual(self.h.host('lifeline',name=name)[0],400)
            self.assertEqual(self.team.post('/api/lifeline',{'round_id':self.app.round['id'],'name':name})[0],400)
            self.assertFalse(self.app.round['lifelines'][name])
            self.assertIsNone(self.app.round['lifeline'])
            self.assertIsNone(self.app.round['deadline'])
            self.assertEqual(self.app.round['pending'],pending)
        self.clock.advance(400)
        self.assertEqual(self.app.time_left(),held)
        self.assertEqual(self.h.host('manual_reply',text='Here is my concern.',techniques=[])[0],200)
        self.assertEqual(self.h.host('lifeline',name='friend')[0],200)
    def test_cancel_pending_unblocks_lifeline(self):
        self.start();self.h.host('manual',enabled=True);self.team.chat()
        self.assertEqual(self.h.host('cancel_pending')[0],200)
        self.assertEqual(self.app.round['used'],0)
        self.assertEqual(self.h.host('lifeline',name='audience')[0],200)
    def test_captured_transcript_eligible_with_zero_count(self):
        self.start();self.h.host('prompt_mode',mode='manual')
        self.assertEqual(self.team.chat('What concerns you?')[0],200)
        self.assertEqual(self.app.round['used'],0)
        self.h.host('end')
        self.app.config.update(rubric='TEST normalized rubric',rubric_approved=True)
        self.app.api_key='mock-no-network'
        self.app.ai_transport=lambda *args:{'score':75,'rationale':'Fixture evidence','calculation':'Fixture 75/100','limitations':'Mock only'}
        self.assertEqual(self.h.post('/api/evaluate',{'round_id':self.app.round['id']})[0],200)
    def test_mirror_counter_does_not_supply_transcript(self):
        self.start();self.h.host('prompt_mode',mode='manual')
        self.assertEqual(self.h.host('prompt_adjust',delta=-1,expected_used=0)[0],200)
        self.h.host('end');self.app.api_key='mock-no-network'
        self.app.config.update(rubric='TEST rubric',rubric_approved=True)
        called=[];self.app.ai_transport=lambda *args:called.append(True)
        self.assertEqual(self.h.post('/api/evaluate',{'round_id':self.app.round['id']})[0],400)
        self.assertEqual(called,[])
        self.assertIsNone(self.app.round['ai'])
    def test_prompt_set_stale_guard_and_bounds(self):
        self.assertEqual(self.h.host('prompt_set',remaining=2,expected_used=0)[0],200)
        self.assertEqual(self.app.round['used'],4)
        self.assertEqual(self.h.host('prompt_set',remaining=1,expected_used=0)[0],409)
        self.assertEqual(self.h.host('prompt_set',remaining=7,expected_used=4)[0],400)
        self.assertEqual(self.app.round['used'],4)
    def test_live_config_preserves_round(self):
        self.start();before=copy.deepcopy(self.app.round)
        self.assertEqual(self.config(max_prompts=2)[0],400)
        self.assertEqual(self.app.round,before)

if __name__=='__main__':unittest.main(verbosity=2)
