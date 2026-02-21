const CACHE_NAME = 'maja-chess-v1';
const ASSETS = [
    './',
    './index.html',
    './app.js',
    './engine.js',
    './stockfish.js',
    './stockfish.wasm',
    './manifest.json',
    './icon-192.png',
    './icon-512.png',
    './img/pieces/wP.png',
    './img/pieces/wR.png',
    './img/pieces/wN.png',
    './img/pieces/wB.png',
    './img/pieces/wQ.png',
    './img/pieces/wK.png',
    './img/pieces/bP.png',
    './img/pieces/bR.png',
    './img/pieces/bN.png',
    './img/pieces/bB.png',
    './img/pieces/bQ.png',
    './img/pieces/bK.png',
    'https://code.jquery.com/jquery-3.5.1.min.js',
    'https://unpkg.com/@chrisoakman/chessboardjs@1.0.0/dist/chessboard-1.0.0.min.css',
    'https://unpkg.com/@chrisoakman/chessboardjs@1.0.0/dist/chessboard-1.0.0.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/chess.js/0.10.3/chess.min.js',
    'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(ASSETS);
        })
    );
});

self.addEventListener('fetch', (event) => {
    event.respondWith(
        caches.match(event.request).then((response) => {
            return response || fetch(event.request);
        })
    );
});
