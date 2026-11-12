'use strict';

// Separate HTTP server for Prometheus. Only GET /metrics; everything else 404.
// The ALB never routes here; access is the monitoring security group's job.

const http = require('node:http');
const { register } = require('./registry');

function startMetricsServer(port) {
  const server = http.createServer(async (req, res) => {
    const path = (req.url || '').split('?')[0];
    if (req.method !== 'GET' || path !== '/metrics') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found. Metrics are at GET /metrics\n');
      return;
    }
    try {
      const body = await register.metrics();
      res.writeHead(200, { 'Content-Type': register.contentType });
      res.end(body);
    } catch (err) {
      console.error(`error: collecting metrics failed: ${err.message}`);
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('metrics collection failed\n');
    }
  });

  server.on('error', (err) => {
    console.error(`error: metrics server failed: ${err.message}`);
    process.exit(1);
  });
  server.listen(port, '0.0.0.0', () => {
    console.log(`metrics listening on :${port}`);
  });
  return server;
}

module.exports = { startMetricsServer };
