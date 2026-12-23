"""v3 WSGI integration, migration, concurrency and evidence regressions."""
import copy
import json
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from maintenance_tests.test_maintenance import Client, Clock
from server import TrialsApp
from v2_core import TrialsApp as LegacyApp

class LiveTests(unittest.TestCase):
    def setUp(self):
        self.clock=Clock()
        self.app=TrialsApp({'HOST_PASSWORD':'test-host-password','PUBLIC_URL':'http://localhost:8000'},clock=self.clock)
        self.h=Client(self.app).login()
        self.a=Client(self.app)
        self.team=Client(self.app).claim('team')
    def start(self):
        self.assertEqual(self.h.host('start')[0],200)
    def vote(self,client=None,score=50,sequence=1,**kw):
        return (client or self.a).post('/api/audience',{'op':'vote','round_id':self.app.round['id'],'score':score,'sequence':sequence,**kw})
    def test_six_characters_and_rapid_response_nurse(self):
        self.assertEqual([c['character'] for c in self.app.config['cases']],['Nephrologist','EM Attending','EM Resident','Dialysis RN','Paramedic','RRT RN'])
        for i in range(6):
            self.assertEqual(self.h.host('prepare',case_id=i,team='Group')[0],200)
            self.assertEqual(self.app.round['case_id'],i)
        self.assertIn('rapid response nurse',self.app.config['cases'][5]['prompt'].lower())
    def test_no_default_and_first_real_value(self):
        self.start()
        self.assertEqual(self.app.round['votes'],{})
        self.assertEqual(self.vote(score=0)[0],200)
        self.assertEqual(self.app.audience_summary(self.app.round),0)
    def test_latest_value_one_weight_and_average(self):
        self.start();b=Client(self.app)
        self.vote(score=20);self.vote(score=80,sequence=2);self.vote(b,40)
        self.assertEqual(len(self.app.round['votes']),2)
        self.assertEqual(self.app.audience_summary(self.app.round),60)
    def test_duplicate_and_stale_sequence(self):
        self.start();self.vote(score=70,sequence=4)
        self.assertTrue(self.vote(score=70,sequence=4)[1]['duplicate'])
        self.assertEqual(self.vote(score=20,sequence=3)[0],409)
        self.assertEqual(self.app.audience_summary(self.app.round),70)
    def test_invalid_values_are_atomic(self):
        self.start()
        for n,v in enumerate([True,-1,101,1.2,'50',None]):
            self.clock.advance(2)
            self.assertEqual(self.vote(score=v,sequence=n)[0],400)
            self.assertEqual(self.app.round['votes'],{})
    def test_withdraw_produces_gap_not_zero(self):
        self.start();self.vote(score=90)
        status,_=self.a.post('/api/audience',{'op':'withdraw','round_id':self.app.round['id'],'sequence':2})
        self.assertEqual(status,200)
        self.assertEqual(self.app.round['votes'],{})
        self.assertIsNone(self.app.round['feedback']['timeline'][-1]['average'])
    def test_new_round_rejects_old_submission(self):
        self.start();old=self.app.round['id'];self.h.host('end');self.h.host('prepare',case_id=5,team='B');self.start()
        self.assertEqual(self.vote(round_id=old)[0],409)
        self.assertEqual(self.app.round['votes'],{})
    def test_pause_closes_dial_and_resume_reopens(self):
        self.start();self.h.host('pause');self.assertEqual(self.vote()[0],409)
        self.h.host('resume');self.assertEqual(self.vote()[0],200)
    def test_end_closes_dial_and_freezes_elapsed(self):
        self.start();self.clock.advance(30);self.h.host('end')
        self.assertEqual(self.vote()[0],409)
        self.clock.advance(100)
        self.assertEqual(self.a.get('/api/state?view=audience')[1]['round']['feedback']['elapsed'],30)
    def test_timeout_uses_deadline_not_poll_time(self):
        self.start();self.clock.advance(999)
        self.a.get('/api/state?view=audience')
        self.assertEqual(self.app.round['phase'],'scoring')
        self.assertEqual(self.app.round['feedback']['ended_at']-self.app.round['feedback']['started_at'],300)
    def test_graph_private_until_post_end_reveal(self):
        self.start();self.vote()
        for v in ('screen','audience'):
            self.assertEqual(self.a.get('/api/state?view='+v)[1]['round']['feedback']['timeline'],[])
        self.assertEqual(self.h.host('reveal_graph')[0],409)
        self.h.host('end');self.h.host('reveal_graph')
        self.assertTrue(self.a.get('/api/state?view=screen')[1]['round']['feedback']['timeline'])
    def test_phone_average_hidden_projector_optional(self):
        self.start();self.vote()
        self.assertIsNone(self.a.get('/api/state?view=audience')[1]['round']['feedback']['average'])
        self.assertEqual(self.a.get('/api/state?view=screen')[1]['round']['feedback']['average'],50)
        self.h.host('show_average',show=False)
        self.assertIsNone(self.a.get('/api/state?view=screen')[1]['round']['feedback']['average'])
    def test_exports_have_no_identity_or_capability(self):
        self.start();self.vote()
        obj=self.h.get('/api/export?kind=event')[1]
        raw=json.dumps(obj)
        for token in ('sequences','members','tt_host','tt_audience','judge1','votes'):
            self.assertNotIn('"'+token+'"',raw)
        for code in self.app.codes.values():self.assertNotIn(code,raw)
        self.assertEqual(obj['round']['feedback']['count'],1)
    def test_exports_and_private_views_require_auth(self):
        for p in ('/api/export?kind=event','/api/state?view=host','/api/state?view=team'):
            self.assertEqual(self.a.get(p)[0],403)
    def test_judges_retired_and_reactions_do_not_rate(self):
        self.assertEqual(self.a.get('/judge/1')[0],410)
        self.assertEqual(self.a.post('/api/judge/1',{})[0],410)
        self.start()
        before=copy.deepcopy(self.app.round['feedback'])
        self.assertEqual(self.a.post('/api/audience',{'op':'reaction','round_id':self.app.round['id'],'kind':'heart'})[0],200)
        self.assertEqual(self.app.round['votes'],{})
        self.assertEqual(self.app.round['feedback'],before)
        public=self.a.get('/api/state?view=screen')[1]
        self.assertNotIn('judges',public['round']);self.assertNotIn('ai',public['round']);self.assertNotIn('winner',public)
    def test_comments_pending_until_moderated(self):
        self.start()
        self.a.post('/api/audience',{'op':'comment','round_id':self.app.round['id'],'text':'A specific observation.'})
        self.assertEqual(self.a.get('/api/state?view=audience')[1]['round']['comments'],[])
        self.h.host('moderate',id=self.app.round['comments'][0]['id'],status='approved')
        self.assertEqual(len(self.a.get('/api/state?view=audience')[1]['round']['comments']),1)
    def test_prompt_counter_no_transcript_fabrication(self):
        self.start();self.h.host('prompt_adjust',delta=-1,expected_used=0)
        self.assertEqual(len(self.app.round['chat']),1)
        self.assertEqual(self.h.host('prompt_adjust',delta=-1,expected_used=0)[0],409)
    def test_manual_pending_holds_timer_and_blocks_lifeline(self):
        self.start();self.h.host('manual',enabled=True);self.team.chat('What was your perspective?')
        held=self.app.time_left();self.clock.advance(500)
        self.assertEqual(self.app.time_left(),held)
        self.assertEqual(self.h.host('lifeline',name='friend')[0],400)
        self.h.host('manual_reply',text='I was worried about the handoff.',techniques=[])
        self.assertEqual(len(self.app.round['chat']),3)
        self.assertIsNotNone(self.app.round['chat'][1]['elapsed_seconds'])
    def test_lifeline_pauses_and_closes_once(self):
        self.start();self.assertEqual(self.h.host('lifeline',name='toolkit')[0],200)
        self.assertTrue(self.app.round['paused']);self.assertEqual(self.vote()[0],409)
        self.assertEqual(self.h.host('finish_lifeline')[0],200)
        self.assertFalse(self.app.round['paused'])
        self.assertEqual(self.h.host('lifeline',name='toolkit')[0],400)
    def test_external_import_requires_review_and_no_fabricated_times(self):
        self.start();self.h.host('end')
        self.assertEqual(self.h.host('import_transcript',entries=[{'role':'user','text':'What were you noticing?'}])[0],200)
        self.assertNotIn('elapsed_seconds',self.app.round['chat'][0])
        self.assertEqual(self.h.host('import_transcript',entries=[])[0],409)
    def test_invalid_import_is_atomic(self):
        before=copy.deepcopy(self.app.config)
        cfg=copy.deepcopy(before);cfg['cases'][5]['targets']=['invented']
        self.assertEqual(self.h.host('import_config',config=cfg)[0],400)
        self.assertEqual(self.app.config,before)
    def test_settings_question_frozen_during_live(self):
        self.start();before=copy.deepcopy(self.app.round['feedback']['question'])
        self.assertEqual(before['id'],'character-confidence-v1')
        cfg=copy.deepcopy(self.app.config);cfg['question_id']='conversation'
        self.assertEqual(self.h.host('config',**cfg)[0],400)
        self.assertEqual(self.app.round['feedback']['question'],before)
    def test_marker_limits_and_graph_reset(self):
        self.start();self.clock.advance(5)
        self.assertEqual(self.h.host('marker',text='Specific invitation')[0],200)
        self.assertEqual(self.h.host('marker',text='future',at=20)[0],400)
        self.h.host('end');self.h.host('reveal_graph');self.h.host('complete')
        self.h.host('prepare',case_id=1,team='Next')
        self.assertEqual(self.app.round['feedback']['markers'],[])
        self.assertFalse(self.app.round['feedback']['graph_revealed'])
    def test_ai_requires_exact_group_evidence_and_no_numeric_score(self):
        self.start();self.team.chat('What were you noticing?');self.h.host('end')
        self.app.api_key='mock';self.app.config.update(rubric='Observe curiosity.',rubric_approved=True)
        self.app.ai_transport=lambda *a:{'observations':[{'turn':1,'quote':'What were you noticing?','behavior':'Curiosity','interpretation':'Invites perspective.'}],'limitations':'Text only.'}
        self.assertEqual(self.h.post('/api/evaluate',{'round_id':self.app.round['id']})[0],200)
        self.assertNotIn('score',self.app.round['ai'])
        prior=copy.deepcopy(self.app.round['ai'])
        self.app.ai_transport=lambda *a:{'observations':[{'turn':1,'quote':'fabricated','behavior':'x','interpretation':'x'}],'limitations':'Text only.'}
        self.assertEqual(self.h.post('/api/evaluate',{'round_id':self.app.round['id']})[0],502)
        self.assertEqual(prior,self.app.round['ai'])
    def test_ai_without_transcript_does_not_call_provider(self):
        self.start();self.h.host('end')
        self.app.api_key='mock';self.app.config.update(rubric='Observe curiosity.',rubric_approved=True)
        called=[];self.app.ai_transport=lambda *a:called.append(1)
        self.assertEqual(self.h.post('/api/evaluate',{'round_id':self.app.round['id']})[0],400)
        self.assertEqual(called,[])
    def test_static_pages_and_health(self):
        for path in ('/','/host','/screen','/team','/v3.js','/v3.css','/feedback_ui.js','/qr.png','/healthz'):
            self.assertEqual(self.a.get(path)[0],200,path)
        self.assertEqual(self.a.get('/healthz')[1]['version'],'3.0.0-live-audience')
    def test_concurrent_audience_updates_preserve_all_members(self):
        self.start();clients=[Client(self.app) for _ in range(100)]
        with ThreadPoolExecutor(max_workers=12) as pool:
            statuses=list(pool.map(lambda pair:self.vote(pair[1],pair[0]%101)[0],enumerate(clients)))
        self.assertEqual(set(statuses),{200});self.assertEqual(len(self.app.round['votes']),100)
        self.assertEqual(self.app.audience_summary(self.app.round),49.5)
    def test_restart_pauses_and_preserves_votes(self):
        with tempfile.TemporaryDirectory() as folder:
            cfg={'HOST_PASSWORD':'test-host-password','PUBLIC_URL':'http://localhost:8000','DATA_DIR':folder,'STORE_ROUNDS':'1'}
            app=TrialsApp(cfg,clock=self.clock);h=Client(app).login();a=Client(app)
            h.host('start');a.post('/api/audience',{'op':'vote','round_id':app.round['id'],'sequence':1,'score':77})
            app.persist();restored=TrialsApp(cfg,clock=self.clock)
            self.assertTrue(restored.round['paused']);self.assertIsNone(restored.round['deadline'])
            self.assertEqual(restored.audience_summary(restored.round),77)
    def test_legacy_migration_keeps_backup_and_archives_event(self):
        with tempfile.TemporaryDirectory() as folder:
            cfg={'HOST_PASSWORD':'test-host-password','DATA_DIR':folder,'STORE_ROUNDS':'1'}
            old=LegacyApp(cfg,clock=self.clock);old.persist()
            original=(Path(folder)/'config.json').read_bytes()
            app=TrialsApp(cfg,clock=self.clock)
            self.assertEqual((Path(folder)/'config.json.pre-v3').read_bytes(),original)
            self.assertEqual(app.config['schema_version'],3)
            self.assertTrue(app.history[-1]['legacy'])
            self.assertEqual(len(TrialsApp(cfg,clock=self.clock).config['cases']),6)

if __name__=='__main__':unittest.main(verbosity=2)
