const {createRequire}=require("node:module"), req=createRequire(require("node:path").resolve(__dirname,"../chain/package.json"));
const {Connection,PublicKey,Keypair,Transaction}=req("@solana/web3.js"),{ReturnDeskClient,DEVNET_GENESIS}=req("./dist/exports/client.js"),{sendChecked,tokenBalance}=req("./scripts/practice.cjs"),assert=require('node:assert/strict'),fs=require('node:fs');
const s=req('./.practice/seeded.json'),p=req('./.practice/addresses.json'),c=new Connection('https://api.devnet.solana.com','finalized'),role=k=>Keypair.fromSecretKey(new Uint8Array(req('./.practice/'+k+'-keypair.json'))), delay=n=>new Promise(r=>setTimeout(r,n));
const save=(name,obj)=>fs.writeFileSync(__dirname+'/'+name+'.json',JSON.stringify(obj,null,2),{flag:'wx'});
const log=event=>fs.appendFileSync(__dirname+'/trial.jsonl',JSON.stringify(event)+'\n');
const key=x=>new PublicKey(x),asset='PB-07';
async function main(){
assert.equal(process.argv[2],'--practice-devnet');assert.equal(await c.getGenesisHash(),DEVNET_GENESIS);
assert.equal(p.program,'3YsC2nAKrBpsHpctqgTyVt8yhi24NcpWhWwejjUa2sPk');
assert.equal(s.config.programId,p.program);assert.equal(s.config.worker,p.worker);assert.equal(s.loan.borrower,p.borrower);
const worker=role('worker'); assert.equal(worker.publicKey.toBase58(),p.worker);
const client=new ReturnDeskClient(c,{...s.config,signingEnabled:true});
const balance=()=>tokenBalance(c,key(s.borrowerAta),key(s.loan.mint),key(p.borrower));
const vault=()=>tokenBalance(c,key(s.vault),key(s.loan.mint),client.loanAddress(asset,s.loan.loanId));
const loan=await client.getLoan(asset,s.loan.loanId);
assert.equal(loan.termsDigest,s.loan.termsDigest);assert.equal(loan.status,'ACTIVE');
const before=await balance(),locked=await vault();
assert.equal(locked,5000000000n); assert.equal(before,5000000000n);
const ix=await client.returnLoan(asset,s.loan.loanId);assert(!ix.keys.some(k=>k.isSigner&&!k.pubkey.equals(worker.publicKey)));
const signature=await sendChecked(c,worker,[ix],[],log);console.log('return',signature);
await delay(2000);
const returned=await client.getLoan(asset,s.loan.loanId);
assert.equal(returned.status,'RETURNED');assert.equal(await client.getActiveLoan(asset),null);
assert.equal(await balance(),before+locked);assert.equal(await vault(),0n);
await assert.rejects(client.returnLoan(asset,s.loan.loanId),e=>e.code==='STATE_INVALID');
const sim=await c.simulateTransaction(new Transaction().add(ix),[worker]);assert(sim.value.err);assert(JSON.stringify(sim.value.err).includes('6003'));
assert.equal(await balance(),before+locked);assert.equal(await vault(),0n);
save('verified-return',{loan:returned,fundSignature:s.fundSignature,signature,borrowerAta:s.borrowerAta,vault:s.vault,before:String(before),after:String(before+locked),vaultBefore:String(locked),vaultAfter:'0',secondReturnSimulation:sim.value.err});
console.log('refund verified, repeat rejected')
}
main().catch(e=>{console.error(e.message.slice(0,360));process.exitCode=1})
