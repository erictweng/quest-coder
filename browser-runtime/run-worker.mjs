// Web Worker for Run basic: Python (Pyodide) + the same grading engine the runner uses.
// Messages in:  {type: "run", id, source, challenge, runtime}
// Messages out: {type: "ready"} | {type: "failed", message} | {type: "result", id, result} | {type: "error", id, message}
// Runs off the main thread, so the page never freezes; the page terminates this worker if a run hangs.

let runPublic = null;

async function boot() {
  const { pyodideVersion } = await (await fetch("/engine/runtime.json", { cache: "no-cache" })).json();
  const indexURL = `/pyodide/${pyodideVersion}/`;
  const { loadPyodide } = await import(`${indexURL}pyodide.mjs`);
  const pyodide = await loadPyodide({ indexURL, stdout: () => {}, stderr: () => {} });
  const [engine, driver] = await Promise.all(
    ["quest_runner.py", "browser_run.py"].map(async (name) => {
      const response = await fetch(`/engine/${name}`, { cache: "no-cache" });
      if (!response.ok) throw new Error(`could not load ${name}`);
      return response.text();
    })
  );
  pyodide.FS.mkdirTree("/home/pyodide/runner");
  pyodide.FS.writeFile("/home/pyodide/runner/__init__.py", "");
  pyodide.FS.writeFile("/home/pyodide/runner/quest_runner.py", engine);
  pyodide.FS.writeFile("/home/pyodide/runner/browser_run.py", driver);
  pyodide.runPython("import sys\nsys.path.insert(0, '/home/pyodide')\nfrom runner.browser_run import run_public");
  runPublic = pyodide.globals.get("run_public");
}

const booting = boot().then(
  () => self.postMessage({ type: "ready" }),
  (error) => self.postMessage({ type: "failed", message: String(error && error.message ? error.message : error) })
);

self.onmessage = async (event) => {
  const message = event.data;
  if (!message || message.type !== "run") return;
  await booting;
  if (!runPublic) {
    self.postMessage({ type: "error", id: message.id, message: "Python is not available" });
    return;
  }
  try {
    const result = JSON.parse(runPublic(message.source, JSON.stringify(message.challenge), JSON.stringify(message.runtime)));
    self.postMessage({ type: "result", id: message.id, result });
  } catch (error) {
    self.postMessage({ type: "error", id: message.id, message: String(error && error.message ? error.message : error) });
  }
};
