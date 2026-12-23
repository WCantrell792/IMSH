"""Regression coverage for restored v3 emoji reactions."""
import copy
import unittest
from v3_app import LiveTrialsApp
from v2_core import APIError

class ReactionsTest(unittest.TestCase):
    def setUp(self):
        self.app=LiveTrialsApp(config={})
        self.app.require=lambda *args: None
        self.app.host_action({'op':'start','round_id':self.app.round['id']},{})
    def send(self,kind='heart',uid='phone'):
        return self.app.audience_action({'op':'reaction','round_id':self.app.round['id'],'kind':kind},uid)
    def test_reaction_does_not_submit_a_rating(self):
        before=copy.deepcopy(self.app.round['feedback'])
        self.send()
        state=self.app.state('screen','projector',{})
        self.assertTrue(state['reactions_enabled'])
        self.assertEqual(state['reactions'][0]['kind'],'heart')
        self.assertEqual(self.app.round['votes'],{})
        self.assertEqual(self.app.round['feedback'],before)
    def test_rate_limit(self):
        self.send();self.send()
        with self.assertRaises(APIError) as error:self.send()
        self.assertEqual(error.exception.status,429)
    def test_switch_and_round_validation(self):
        with self.assertRaises(APIError):
            self.app.audience_action({'op':'reaction','kind':'heart','round_id':'old'},'phone')
        self.send()
        self.app.host_action({'op':'switches','round_id':self.app.round['id'],'reactions':False,'suggestions':True},{})
        self.assertEqual(self.app.reactions,[])
        with self.assertRaises(APIError):self.send()
    def test_unknown_reaction_rejected(self):
        with self.assertRaises(APIError):self.send('unknown')
    def test_settings_and_import_preserve_choice(self):
        for enabled in (False,True):
            cfg=copy.deepcopy(self.app.config);cfg['reactions']=enabled
            self.app.import_configuration(cfg)
            self.assertEqual(self.app.config['reactions'],enabled)

if __name__=='__main__':unittest.main()
