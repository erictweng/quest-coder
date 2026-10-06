#!/bin/sh

set -u

script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
tmp_root=$(mktemp -d "${TMPDIR:-/tmp}/qc-pre-push.XXXXXX") || exit 1
trap 'rm -rf "$tmp_root"' EXIT HUP INT TERM

remote="$tmp_root/remote.git"
seed="$tmp_root/seed"
work="$tmp_root/work"
log="$tmp_root/case.log"
failures=0

pass() {
  printf 'PASS: %s\n' "$1"
}

fail() {
  printf 'FAIL: %s\n' "$1"
  if [ -s "$log" ]; then
    sed 's/^/  /' "$log"
  fi
  failures=$((failures + 1))
}

expect_success() {
  name=$1
  shift
  : >"$log"
  if "$@" >"$log" 2>&1; then
    pass "$name"
  else
    fail "$name"
  fi
}

expect_failure() {
  name=$1
  shift
  : >"$log"
  if "$@" >"$log" 2>&1; then
    fail "$name"
  else
    pass "$name"
  fi
}

git init --bare "$remote" >"$log" 2>&1 || {
  fail "fixture bare remote created"
  exit 1
}
git init -b main "$seed" >"$log" 2>&1 || {
  fail "fixture seed repository created"
  exit 1
}
printf 'seed\n' >"$seed/file.txt"
git -C "$seed" add file.txt
git -C "$seed" -c user.name='Hook Test' -c user.email='hook-test@example.invalid' commit -m seed >"$log" 2>&1 || {
  fail "fixture seed commit created"
  exit 1
}
git -C "$seed" remote add origin "$remote"
git -C "$seed" push -u origin main >"$log" 2>&1 || {
  fail "fixture main branch seeded"
  exit 1
}
git --git-dir="$remote" symbolic-ref HEAD refs/heads/main
git clone "$remote" "$work" >"$log" 2>&1 || {
  fail "fixture clone created"
  exit 1
}
cp "$script_dir/pre-push" "$work/.git/hooks/pre-push"
chmod +x "$work/.git/hooks/pre-push"

printf 'blocked main\n' >>"$work/file.txt"
git -C "$work" add file.txt
git -C "$work" -c user.name='Hook Test' -c user.email='hook-test@example.invalid' commit -m 'blocked main update' >"$log" 2>&1 || exit 1
expect_failure "push to main rejected" git -C "$work" push origin main
git -C "$work" reset --hard origin/main >"$log" 2>&1 || exit 1

git -C "$work" checkout -b agent/x/y >"$log" 2>&1 || exit 1
printf 'new branch\n' >>"$work/file.txt"
git -C "$work" add file.txt
git -C "$work" -c user.name='Hook Test' -c user.email='hook-test@example.invalid' commit -m 'new agent branch' >"$log" 2>&1 || exit 1
expect_success "new agent/x/y branch accepted" git -C "$work" push -u origin agent/x/y

printf 'fast forward\n' >>"$work/file.txt"
git -C "$work" add file.txt
git -C "$work" -c user.name='Hook Test' -c user.email='hook-test@example.invalid' commit -m 'fast-forward update' >"$log" 2>&1 || exit 1
expect_success "fast-forward update accepted" git -C "$work" push origin agent/x/y

git -C "$work" reset --hard HEAD~1 >"$log" 2>&1 || exit 1
expect_failure "force push rejected" git -C "$work" push --force origin agent/x/y

expect_failure "remote branch deletion rejected" git -C "$work" push origin --delete agent/x/y

git -C "$work" checkout main >"$log" 2>&1 || exit 1
printf 'allowed main\n' >>"$work/file.txt"
git -C "$work" add file.txt
git -C "$work" -c user.name='Hook Test' -c user.email='hook-test@example.invalid' commit -m 'allowed protected update' >"$log" 2>&1 || exit 1
expect_success "escape hatch works" env QC_ALLOW_PROTECTED_PUSH=1 git -C "$work" push origin main

if [ "$failures" -ne 0 ]; then
  printf 'FAIL: %s case(s) failed\n' "$failures"
  exit 1
fi

printf 'PASS: all pre-push hook cases\n'
