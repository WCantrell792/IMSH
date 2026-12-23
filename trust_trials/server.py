"""Trust Trials v3. Existing Render entrypoint remains server:app."""
import os
from wsgiref.simple_server import make_server
from v2_core import QuietHandler, ThreadedWSGIServer
from v3_app import LiveTrialsApp
TrialsApp=LiveTrialsApp
app=TrialsApp()
if __name__=='__main__':
    with make_server('0.0.0.0',int(os.environ.get('PORT','8000')),app,server_class=ThreadedWSGIServer,handler_class=QuietHandler) as httpd:
        httpd.serve_forever()
