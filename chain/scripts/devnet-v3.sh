#!/usr/bin/env bash
set -euo pipefail
expected=cea863582db3b4415d27fcd78a5e4dcd82107b685914ffaff91bc2087f600808
work=$(mktemp -d /tmp/return-desk-v3.XXXXXX)
mkdir -p "$work/platform" "$work/build"
cd "$work"
curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --max-time 600 \
  -o platform.tar.bz2 https://github.com/anza-xyz/platform-tools/releases/download/v1.57/platform-tools-linux-x86_64.tar.bz2
printf '%s  platform.tar.bz2\n' b0f7af104adf726fff2a6a09ea2eb2f2d2965c92295f4d7388c08d140e0c2b00 | sha256sum --check
tar -xjf platform.tar.bz2 -C "$work/platform"
cd "$work/build"
grep -Fx 'solana-program = "=2.2.1"' /input/Cargo.toml >/dev/null
sed -e 's/^solana-program = "=2\.2\.1"$/solana-program = "=2.3.0"/' /input/Cargo.toml > Cargo.toml
cp /v3.lock Cargo.lock
cp -r /input/.cargo /input/src .
export PATH="$work/platform/rust/bin:$work/platform/llvm/bin:$PATH"
export RUSTC="$work/platform/rust/bin/rustc"
export CARGO_TARGET_DIR="$work/build/target"
cargo --version
rustc --version
cargo build --target sbpfv3-solana-solana --release --locked
llvm-objcopy --strip-all target/sbpfv3-solana-solana/release/libreturn_desk.so "$work/devnet_v3.so"
cd "$work"
printf '%s  devnet_v3.so\n' "$expected" | sha256sum --check
install -m 0644 devnet_v3.so /output/devnet_v3.so
