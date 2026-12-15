"""Inspect the actual judge candidate and print its hash. Never print bundle data."""
import hashlib
import os
from argparse import ArgumentParser
from pathlib import Path
import re
import shutil
import subprocess
import sys
from zipfile import ZipFile

# Permissions the judge build may request. Anything else (location, contacts, storage, SMS, ...) fails the check.
ALLOWED_PERMISSIONS = {
    'android.permission.CAMERA',
    'android.permission.INTERNET',
    # Short-lived, non-exported service keeps the user-initiated wallet handoff alive.
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.VIBRATE',
    'android.permission.ACCESS_NETWORK_STATE',
    'android.permission.MODIFY_AUDIO_SETTINGS',
    'com.jatinvats.returndesk.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION',
}
DEBUG_SUBJECT = re.compile(r'CN=Android Debug', re.I)


def build_tool(name):
    """Newest Android SDK build-tools binary (apksigner/aapt2). ANDROID_HOME or the default Windows SDK path."""
    sdk = Path(os.environ.get('ANDROID_HOME') or os.environ.get('ANDROID_SDK_ROOT') or Path(os.environ.get('LOCALAPPDATA', '')) / 'Android' / 'Sdk')
    versions = sorted((sdk / 'build-tools').glob('*'), key=lambda p: [int(x) if x.isdigit() else 0 for x in p.name.split('.')])
    for version in reversed(versions):
        for candidate in (version / f'{name}.bat', version / f'{name}.exe', version / name):
            if candidate.exists():
                return str(candidate)
    raise ValueError(f'Android SDK build-tools {name} not found; set ANDROID_HOME')


def check_signature_and_manifest(apk):
    """APK Signature Scheme check, release certificate (never the debug key), and an allowlist of permissions."""
    signed = subprocess.run([build_tool('apksigner'), 'verify', '--verbose', '--print-certs', str(apk)],
                            capture_output=True, text=True, shell=False)
    if signed.returncode != 0 or 'Verifies' not in signed.stdout:
        raise ValueError('APK signature does not verify')
    if DEBUG_SUBJECT.search(signed.stdout):
        raise ValueError('APK is signed with the Android debug certificate')
    digest = re.search(r'certificate SHA-256 digest: ([0-9a-f]{64})', signed.stdout)
    if not digest:
        raise ValueError('Signer certificate digest not found')
    dumped = subprocess.run([build_tool('aapt2'), 'dump', 'permissions', str(apk)], capture_output=True, text=True)
    if dumped.returncode != 0:
        raise ValueError('Could not read the manifest permissions')
    requested = set(re.findall(r"uses-permission: name='([^']+)'", dumped.stdout))
    extra = sorted(requested - ALLOWED_PERMISSIONS)
    if extra:
        raise ValueError(f'Unexpected permissions: {", ".join(extra)}')
    badging = subprocess.run([build_tool('aapt2'), 'dump', 'badging', str(apk)], capture_output=True, text=True)
    if "application-debuggable" in badging.stdout:
        raise ValueError('APK is debuggable')
    return digest.group(1), sorted(requested)


def verify(apk, origin):
    with ZipFile(apk) as archive:
        names = archive.namelist()
        abis = {name.split('/')[1] for name in names if name.startswith('lib/') and name.endswith('.so')}
        if abis != {'arm64-v8a'} or 'assets/index.android.bundle' not in names:
            raise ValueError('Expected ARM64 native libraries and embedded React Native bundle')
        bundle = archive.read('assets/index.android.bundle')
        if origin.encode() not in bundle:
            raise ValueError('Verified service origin is missing from the embedded bundle')
        if b'127.0.0.1:8789' in bundle:
            raise ValueError('Pilot loopback URL leaked into the judge bundle')
        forbidden = re.compile(rb'(?i)([Xx]-[Cc][Gg]-(?:demo|pro)-api-key|JUPITER_API_KEY|COINGECKO_API_KEY|-----BEGIN [A-Z ]*PRIVATE KEY-----)')
        if forbidden.search(bundle) or any(re.search(r'(?i)(?:^|/)(?:\.env[^/]*|\.dev\.vars[^/]*|[^/]*-keypair\.json)$', name) for name in names):
            raise ValueError('APK contains a provider credential marker or a private-config filename')


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('expected_origin')
    parser.add_argument('destination', nargs='?', type=Path)
    args = parser.parse_args()
    try:
        apk = args.source
        verify(apk, args.expected_origin)
        certificate, permissions = check_signature_and_manifest(apk)
        print(f'signer certificate SHA-256 {certificate}')
        print(f'permissions {" ".join(permissions)}')
        if args.destination:
            with apk.open('rb') as input_file, args.destination.open('xb') as output_file:
                shutil.copyfileobj(input_file, output_file)
            apk = args.destination
        with apk.open('rb') as stream:
            print(f'{hashlib.file_digest(stream, "sha256").hexdigest()}  {apk}')
    except (OSError, ValueError) as error:
        sys.exit(f'APK verification failed: {error}')
