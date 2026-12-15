from pathlib import Path
import json,sys,re
from urllib.parse import urlparse
root=Path(__file__).resolve().parents[1]
def read(f):return (root/f).read_text(encoding='utf-8')
def data(f):return json.loads(read(f))
def main():
    env={}
    f=root/'mobile/.env.local'
    if f.exists():
        for line in f.read_text(encoding='utf-8-sig').splitlines():
            k,_,v=line.partition('=')
            if k in {'EXPO_PUBLIC_SERVICE_URL','EXPO_PUBLIC_DESK_DEVNET'}:env[k]=v.strip().strip('"').strip("'")
    url=urlparse(env.get('EXPO_PUBLIC_SERVICE_URL',''))
    flags=[]
    def check(ok,label):
        print('PASS' if ok else 'CHECK', label)
        flags.append(ok)
    check(url.scheme=='https' and bool(url.hostname) and url.hostname not in ('localhost','10.0.2.2','127.0.0.1','::1') and not url.username and not url.password and not url.query and not url.fragment,'Local Expo URL is a candidate HTTPS endpoint. Verify from a separate network.')
    trial=data('integration/prepared-loan.json')
    m=data('mobile/config/devnet-pilot.json')
    check(env.get('EXPO_PUBLIC_DESK_DEVNET')=='1' and m['config']['practice'] and m['config']['cluster']=='devnet' and all(m['config'].get(k)==v for k,v in trial['config'].items() if k!='signingEnabled') and m['loan']['loanId']==trial['loan']['loanId'],'Local pilot matches the recorded trial')
    r=data('integration/verified-return.json')
    check(r['loan']['status']=='RETURNED' and int(r['after'])-int(r['before'])==int(r['vaultBefore'])==int(r['loan']['principalRaw']) and int(r['vaultAfter'])==0 and r['loan']['loanId']!=trial['loan']['loanId'],'Recorded return balances reconcile and the second loan has a different ID')
    print('Local files only. Device signing, backend reachability and current chain state require separate tests.')
    return 0 if all(flags) else 1
if __name__=='__main__':sys.exit(main())
