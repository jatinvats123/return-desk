#!/usr/bin/env bash
set -euo pipefail
# Compile on Linux storage: extracting crates through the Windows bind mount is slow.
build_root=$(mktemp -d /tmp/return-desk-build.XXXXXX)
cp /input/Cargo.toml /input/Cargo.lock "$build_root/"
cp -r /input/src /input/.cargo "$build_root/"
cd "$build_root"
export CARGO_HOME=/cache/cargo
export CARGO_TARGET_DIR=/cache/target
solana --version
cargo --version
cargo build-sbf --version
cargo build-sbf -- --locked
mkdir -p /input/target/deploy
cp /cache/target/deploy/return_desk.so /input/target/deploy/return_desk.so
# Build-generated keypairs stay in Docker build storage and are never exported.
sha256sum /input/target/deploy/return_desk.so
