const { spawn, execFileSync } = require('node:child_process');
const readline = require('node:readline');
const path = require('node:path');
const { PublicKey } = require('@solana/web3.js');
class RuntimeBridge {
  constructor() {
    const root = path.resolve(__dirname, '..');
    this.name = `return-desk-p4-smoke-${process.pid}`;
    this.pending = new Map(); this.id = 0;
    this.child = spawn('docker', ['run', '--rm', '-i', '--network', 'none', '--name', this.name,
      '--mount', `type=bind,source=${root},target=/work`, '--workdir', '/work', '--env', 'PYTHONPATH=/work/.cache/python-linux',
      'python@sha256:5f0cc9bc924d72614831d2b1575de5d7c4114609a0d42ca60dfc2f0abca10dd6',
      'python', '-u', 'scripts/litesvm_bridge.py'], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
    readline.createInterface({ input: this.child.stdout }).on('line', line => {
      try {
        const reply = JSON.parse(line); const pending = this.pending.get(reply.id);
        if (!pending) return; this.pending.delete(reply.id); clearTimeout(pending.timer);
        reply.error ? pending.reject(new Error(reply.error)) : pending.resolve(reply.result);
      } catch (error) { this.rejectAll(error); }
    });
    this.closed = new Promise(resolve => this.child.once('close', code => { this.rejectAll(new Error(`Runtime bridge exited ${code}`)); resolve(code); }));
    this.child.on('error', error => this.rejectAll(error));
    this.child.stdin.on('error', error => this.rejectAll(error));
  }
  rejectAll(error) { for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(error); } this.pending.clear(); }
  call(method, ...params) {
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`Runtime timeout: ${method}`)); }, 30_000);
      this.pending.set(id, { resolve, reject, timer }); this.child.stdin.write(`${JSON.stringify({ id, method, params })}\n`);
    });
  }
  getGenesisHash() { return this.call('getGenesisHash'); }
  async getAccountInfo(address) {
    const a = await this.call('getAccountInfo', address.toBase58());
    return a && { ...a, owner: new PublicKey(a.owner), data: Buffer.from(a.data, 'base64') };
  }
  getMinimumBalanceForRentExemption(size) { return this.call('getMinimumBalanceForRentExemption', size); }
  getLatestBlockhash() { return this.call('getLatestBlockhash'); }
  sendRawTransaction(bytes) { return this.call('sendTransaction', Buffer.from(bytes).toString('base64')); }
  getSignatureStatuses(signatures) { return this.call('getSignatureStatuses', signatures); }
  requestAirdrop(address, lamports) { return this.call('requestAirdrop', address.toBase58(), lamports); }
  async close() {
    this.child.stdin.end();
    let timer;
    const code = await Promise.race([this.closed, new Promise(resolve => { timer = setTimeout(() => resolve(null), 5000); })]);
    clearTimeout(timer);
    if (code === null) {
      execFileSync('docker', ['stop', this.name], { stdio: 'ignore', windowsHide: true, timeout: 15000 });
      await this.closed;
    }
  }
}
module.exports = { RuntimeBridge };
