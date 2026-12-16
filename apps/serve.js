// Minimal static HTTP server. Run with Node 22+. Local browser only; no firewall rule needed.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=__dirname;const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',

    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.gif': 'image/gif',
    '.ico': 'image/x-icon'
};

http.createServer((req,res)=>{try{const u=new URL(req.url,'http://localhost');let file=path.resolve(root,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(root+path.sep))throw Error();if(fs.statSync(file).isDirectory())file=path.join(file,'index.html');const ext=path.extname(file);if(!mime[ext])throw Error();res.writeHead(200,{'Content-Type':mime[ext],'Cache-Control':'no-store'});fs.createReadStream(file).pipe(res);}catch{res.writeHead(404);res.end('Not found. Open /kiosk/, /cashier/, /kitchen/ or /display/.');}}).listen(5500,'127.0.0.1',()=>console.log('Tokyo Bytes local pages: http://localhost:5500/kiosk/ (or cashier/, kitchen/, display/)'));
