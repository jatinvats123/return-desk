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
const borrower=role('borrower');assert.equal(borrower.publicKey.toBase58(),p.borrower);
const m=key(s.loan.mint);
const balance=()=>tokenBalance(c,key(s.borrowerAta),m,borrower.publicKey);
const before=await balance();assert.equal(before,10000000000n);
let a=await client.getActiveLoan(asset);
const resume=__dirname+'/planned-second.json';
if (!fs.existsSync(resume)){
assert.equal(a,null);
const r=await fetch('http://127.0.0.1:8789/v1/quote?deskId=desk1&assetId=PB-07&termHours=4&reference=SKR',{redirect:'error'});
const q=await r.json();if(!r.ok)throw new Error(JSON.stringify(q.error));
assert(q.eligible&&q.mode==='live_reference_devnet'&&q.reference==='SKR'&&q.testAsset==='DEMO_SKR'&&q.cluster==='devnet'&&q.termHours===4&&q.assetId===asset&&q.deskId==='desk1'&&q.feeRaw==='0'&&Date.parse(q.expiresAt)>Date.now()+23000&&BigInt(q.principalRaw)<=before&&BigInt(q.principalRaw)>0n);
const offer={assetId:asset,loanId:require('crypto').randomBytes(32).toString('hex'),borrower:p.borrower,mint:s.loan.mint,principalRaw:q.principalRaw,termHours:4,quoteExpiresAt:q.expiresAt,policyVersion:q.policyVersion};
const ix=await client.createOffer(offer);save('planned-second',{offer,q});
console.log('offer',await sendChecked(c,worker,[ix],[],log))
}
const {offer}=JSON.parse(fs.readFileSync(resume));
a=await client.getLoan(asset,offer.loanId);
assert.equal(a.status,'OFFERED');assert.equal(a.termsDigest,req('./dist/exports/client.js').termsDigest(s.config,client.assetAddress(asset),offer));
const ix=await client.fundLoan(asset,offer.loanId,p.borrower,a.termsDigest);
assert(Date.parse(offer.quoteExpiresAt)>Date.now());
const sig=await sendChecked(c,borrower,[ix],[],log); console.log('fund',sig);
const loan=await client.getActiveLoan(asset);
const account=client.loanAddress(asset,offer.loanId),vault=client.vaultAddress(account);
assert.equal(loan.loanId,offer.loanId);assert.equal(loan.status,'ACTIVE');
assert.equal(await balance(),before-BigInt(offer.principalRaw));assert.equal(await tokenBalance(c,vault,m,account),BigInt(offer.principalRaw));
save('prepared-loan',{config:{...s.config,signingEnabled:false},loan,fundSignature:sig,vault:vault.toBase58(),borrowerAta:s.borrowerAta})
}
main().catch(e=>{console.log(e.message.slice(0,260));process.exitCode=1})
