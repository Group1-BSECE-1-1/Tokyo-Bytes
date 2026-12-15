
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;

const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml'
};

http.createServer((req, res) => {
    try {
        const u = new URL(req.url, 'http://localhost');

        let file = path.resolve(
            root,
            '.' + decodeURIComponent(u.pathname)
        );

        if (!file.startsWith(root + path.sep)) {
            throw Error();
        }

        if (fs.statSync(file).isDirectory()) {
            file = path.join(file, 'index.html');
        }

        const ext = path.extname(file).toLowerCase();

        if (!mime[ext]) {
            throw Error();
        }

        res.writeHead(200, {
            'Content-Type': mime[ext],
            'Cache-Control': 'no-store'
        });

        fs.createReadStream(file).pipe(res);

    } catch {
        res.writeHead(404);
        res.end('File not found.');
    }

}).listen(5500, '127.0.0.1', () => {
    console.log('Tokyo Bytes website server running');
    console.log('http://localhost:5500/kiosk/');
    console.log('Serving files from: ' + root);
});
