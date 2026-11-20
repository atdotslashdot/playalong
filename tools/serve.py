#!/usr/bin/env python3
"""Serve the site for development: python3 tools/serve.py [PORT] [--bind ADDRESS]

Sends Cache-Control: no-cache, so the browser revalidates every file and never
runs a stale module; no ?v= cache strings are needed. Pages are real folders,
so /pages/demo-form/ serves pages/demo-form/index.html with no rewrite rules.
"""
import argparse
import functools
import http.server
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('port', nargs='?', type=int, default=8000, help='0 picks a free port')
    parser.add_argument('--bind', default='127.0.0.1')
    args = parser.parse_args()
    server = http.server.ThreadingHTTPServer((args.bind, args.port), functools.partial(Handler, directory=str(ROOT)))
    print(f'Serving {ROOT} on http://{args.bind}:{server.server_address[1]}/', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
