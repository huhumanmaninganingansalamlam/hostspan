import { execFileSync } from "node:child_process";
import { createPublicKey, verify } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repository = "huhumanmaninganingansalamlam/hostspan";
const versionTag = /^v\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/;
const gh = (...args) => execFileSync("gh", [...args, "--repo", repository], { encoding: "utf8" }).trim();

function decode(value, size) {
  if (!value) throw new Error("Missing release public key or signature");
  const bytes = Buffer.from(value, "base64");
  if (bytes.length !== size || bytes.toString("base64") !== value) throw new Error("Invalid release key or signature");
  return bytes;
}

function validateManifest(manifest, tag) {
  if (!versionTag.test(tag)) throw new Error("Expected a release version tag");
  const version = tag.slice(1);
  const desktop = ["linux-amd64.deb", "linux-x86_64.AppImage", "mac-arm64.dmg", "mac-arm64.zip",
    "mac-x64.dmg", "mac-x64.zip", "win-x64.exe", "win-x64.zip"];
  const files = [...desktop.map(suffix => `HostSpan-${version}-${suffix}`), `hostspan-${version}.tgz`].sort();
  const lines = manifest.toString("utf8").split("\n");
  if (lines.pop() !== "" || lines.length !== files.length || files.some((name, i) =>
    !/^[a-f0-9]{64}  /.test(lines[i]) || lines[i].slice(66) !== name)) {
    throw new Error(`Expected the complete, sorted HostSpan asset list for ${tag}`);
  }
}

export function verifyManifest(manifest, tag, publicKey, signature) {
  validateManifest(manifest, tag);
  const key = createPublicKey({
    format: "jwk", key: { kty: "OKP", crv: "Ed25519", x: decode(publicKey, 32).toString("base64url") },
  });
  if (!verify(null, manifest, key, decode(signature, 64))) throw new Error("Release signature verification failed");
  return key.export({ type: "spki", format: "pem" });
}

export function signManifest(manifest, tag, publicKey) {
  validateManifest(manifest, tag);
  decode(publicKey, 32);
  const response = execFileSync("bao", ["write", "-field=signature", "transit/sign/hostspan-release", "input=-"],
    { input: manifest.toString("base64"), encoding: "utf8", timeout: 30_000 }).trim();
  const match = /^vault:v[1-9]\d*:([A-Za-z0-9+/]+=*)$/.exec(response);
  if (!match) throw new Error("Unexpected OpenBao Transit signature");
  verifyManifest(manifest, tag, publicKey, match[1]);
  return match[1];
}

function signRun(tag, runId, publish) {
  if (!/^[1-9]\d*$/.test(runId) || !versionTag.test(tag)) throw new Error("Expected a version tag and release workflow run ID");
  const run = JSON.parse(execFileSync("gh", ["api", `repos/${repository}/actions/runs/${runId}`], { encoding: "utf8" }));
  if (run.path !== ".github/workflows/release.yml" || run.conclusion !== "success" ||
      !["push", "workflow_dispatch"].includes(run.event) || run.head_branch !== tag ||
      run.head_sha !== execFileSync("git", ["rev-parse", "--verify", `refs/tags/${tag}^{commit}`], { encoding: "utf8" }).trim()) {
    throw new Error("Select a successful release build at the exact local tag");
  }
  execFileSync("git", ["merge-base", "--is-ancestor", run.head_sha, "origin/main"]);
  const dir = mkdtempSync(join(tmpdir(), "hostspan-release-"));
  try {
    gh("run", "download", runId, "--name", "release-checksums", "--dir", dir);
    const manifest = readFileSync(join(dir, "SHA256SUMS.txt"));
    const publicKey = gh("variable", "get", "HOSTSPAN_RELEASE_PUBLIC_KEY", "--json", "value", "--jq", ".value");
    const signature = signManifest(manifest, tag, publicKey);
    console.log("OpenBao signature verified locally for", tag, run.head_sha);
    if (publish) {
      const result = gh("workflow", "run", "publish.yml", "--ref", "main", "-f", `release_tag=${tag}`,
        "-f", `build_run=${runId}`, "-f", `signature=${signature}`);
      console.log("Publication requested. Check the publish workflow for the final result.", result);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, tag, runId] = process.argv.slice(2);
  if (mode === "verify") {
    const manifest = readFileSync("SHA256SUMS.txt");
    const { HOSTSPAN_RELEASE_PUBLIC_KEY: publicKey, RELEASE_SIGNATURE: signature } = process.env;
    const pem = verifyManifest(manifest, tag, publicKey, signature);
    writeFileSync("SHA256SUMS.txt.sig", Buffer.from(signature, "base64"), { flag: "wx" });
    writeFileSync("hostspan-release.pem", pem, { flag: "wx" });
  } else if (mode === "sign" || mode === "publish") {
    signRun(tag, runId, mode === "publish");
  } else {
    throw new Error("Usage: node scripts/sign-release.mjs sign|publish vX.Y.Z BUILD_RUN_ID");
  }
}
