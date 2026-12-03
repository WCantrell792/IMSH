import os, json, secrets, socket, threading, io, time
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse
from pathlib import Path
import qrcode
PORT=int(os.environ.get('PORT','8000'))
def local_ip():
    s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM)
    try:
        s.connect(('8.8.8.8',80)); return s.getsockname()[0]
    except OSError: return '127.0.0.1'
    finally: s.close()
URL=(os.environ.get('PUBLIC_URL') or os.environ.get('RENDER_EXTERNAL_URL') or f'http://{local_ip()}:{PORT}').rstrip('/')
lock=threading.Lock()
board=['']*9; turn='X'; players={}; clients={}; winner=''; wins=[]
def outcome():
    global winner,wins
    wins=[]; winner=''
    for a,b,c in [(0,1,2),(3,4,5),(6,7,8),(0,3,6),(1,4,7),(2,5,8),(0,4,8),(2,4,6)]:
        if board[a] and board[a]==board[b]==board[c]: winner=board[a]; wins=[a,b,c]; return
    if all(board): winner='draw'
def state(token):
    role=next((r for r,t in players.items() if t==token),'spectator')
    return dict(board=board,turn=turn,winner=winner,wins=wins,role=role,players=list(players),url=URL)
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def send(self,data,kind='application/json',status=200):
        if kind=='application/json': data=json.dumps(data).encode()
        self.send_response(status); self.send_header('Content-Type',kind); self.send_header('Cache-Control','no-store'); self.send_header('Content-Length',str(len(data))); self.end_headers(); self.wfile.write(data)
    def do_GET(self):
        p=urlparse(self.path).path
        if p=='/': return self.send(Path(__file__).with_name('index.html').read_bytes(),'text/html; charset=utf-8')
        if p=='/qr.png':
            buf=io.BytesIO(); qrcode.make(URL).save(buf,format='PNG'); return self.send(buf.getvalue(),'image/png')
        if p=='/state':
            token=self.headers.get('X-Session','')
            with lock:
                if token in clients: clients[token]=time.monotonic()
                return self.send(state(token))
        self.send({'error':'Not found'},status=404)
    def do_POST(self):
        global board,turn,winner,wins
        try:
            length=int(self.headers.get('Content-Length','0'))
            if length>4096: return self.send({'error':'Request too large'},status=413)
            data=json.loads(self.rfile.read(length) or b'{}')
            if not isinstance(data,dict): raise ValueError()
        except (ValueError,TypeError): return self.send({'error':'Invalid request'},status=400)
        token=self.headers.get('X-Session',''); path=urlparse(self.path).path
        with lock:
            if path=='/join':
                if len(clients)>=500: return self.send({'error':'Demo session is full; restart the server.'},status=503)
                token=secrets.token_urlsafe(24); clients[token]=time.monotonic()
                result=state(token); result['token']=token; return self.send(result)
            if token not in clients: return self.send({'error':'Session expired. Reload this page.'},status=403)
            clients[token]=time.monotonic()
            role=next((r for r,t in players.items() if t==token),'spectator')
            error=''
            if path=='/seat':
                seat=data.get('seat')
                if seat not in ('X','O'): error='Choose X or O.'
                elif role!='spectator': error='Leave your seat before changing sides.'
                elif seat in players: error='That seat was just taken.'
                else: players[seat]=token; board=['']*9; turn='X'; winner=''; wins=[]
            elif path=='/leave':
                if role in players: del players[role]; board=['']*9; turn='X'; winner=''; wins=[]
            elif path=='/move':
                i=data.get('cell')
                if len(players)!=2: error='Waiting for two players.'
                elif role!=turn or winner: error='It is not your turn.'
                elif type(i)!=int or not 0<=i<9 or board[i]: error='Choose an empty square.'
                else:
                    board[i]=role; outcome()
                    if not winner: turn='O' if turn=='X' else 'X'
            elif path=='/reset':
                if role=='spectator': error='Only seated players can start a new round.'
                else: board=['']*9; turn='X'; winner=''; wins=[]
            else: return self.send({'error':'Not found'},status=404)
            result=state(token)
            if error: result['error']=error
            return self.send(result,status=409 if error else 200)
print(f'Open {URL} on your computer. Phones scan the QR code on that page.',flush=True)
print('Keep this terminal open. Press Ctrl+C to end and erase the session.',flush=True)
ThreadingHTTPServer(('0.0.0.0',PORT),Handler).serve_forever()
