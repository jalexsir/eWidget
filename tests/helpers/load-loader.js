"use strict";
// Запускає eWidget-loader.js із підставними Scriptable та GitHub.
const fs = require("node:fs");
const path = require("node:path");
const { createScriptable, textsOf } = require("./scriptable-mock");

const read = (name) => fs.readFileSync(path.join(__dirname, "..", "..", name), "utf8");
const loaderSource = () => read("eWidget-loader.js");
const realModule = () => read("eWidget.js");
const AsyncFunction = (async () => {}).constructor;

// Малий модуль за угодою. trialBody і realBody виконуються у відповідній побудові.
function makeModule(label, { version = "1.01", api = 1, trialBody = "", realBody = "", top = "", result = '{ widget, present: "presentMedium" }', exports = "{ build }" } = {}) {
  return `// eWidget module api=${api} version=${version}
${top}
async function build({ settings, trial }) {
  if (trial) { ${trialBody} } else { ${realBody} }
  const widget = new ListWidget();
  widget.addText(${JSON.stringify(label)});
  widget.addText("settings " + JSON.stringify(settings));
  return ${result};
}
module.exports = ${exports};
// ${"заповнення ".repeat(100)}
// eWidget module end
`;
}

// Репозиторій: publish() додає ревізію до гілки, fail вмикає збої, count рахує запити.
function createGithub(text) {
  const github = {
    branches: {}, texts: new Map(), urls: [], fail: {}, count: { git: 0, api: 0, raw: 0 }, revision: null,
    publish(content, branch = "main") {
      github.revision = (github.texts.size + 1).toString(16).padStart(7, "a").padEnd(40, "0");
      github.texts.set(github.revision, content);
      github.branches[branch] = github.revision;
      return github.revision;
    },
    respond(url) {
      const kind = url.startsWith("https://github.com/") ? "git" : url.startsWith("https://api.github.com/") ? "api"
        : url.startsWith("https://raw.githubusercontent.com/") ? "raw" : null;
      if (!kind) return null;
      github.urls.push(url);
      github.count[kind] += 1;
      if (github.fail[kind]) return github.fail[kind];
      if (kind === "git") {
        const refs = Object.entries(github.branches).map(([branch, revision]) => `003d${revision} refs/heads/${branch}\n`).join("");
        return { body: `001e# service=git-upload-pack\n0000015b${github.revision} HEAD\0multi_ack\n${refs}0000` };
      }
      if (kind === "api") {
        const revision = github.branches[url.split("/commits/")[1]];
        return revision ? { body: revision } : { status: 422, body: "{}" };
      }
      const content = github.texts.get(url.split("/").at(-2));
      return content === undefined ? { status: 404, body: "404: Not Found" } : { body: content };
    },
  };
  if (text !== undefined) github.publish(text);
  return github;
}

function configure(constants) {
  let source = loaderSource();
  for (const [name, value] of Object.entries(constants)) {
    const next = source.replace(new RegExp(`^const ${name} = (\\{[^]*?\\n\\}|[^;]*);`, "m"), () => `const ${name} = ${JSON.stringify(value)};`);
    if (next === source && !source.includes(`const ${name} = ${JSON.stringify(value)};`)) throw new Error(`Немає константи ${name}`);
    source = next;
  }
  return source;
}

async function runLoader({ github = createGithub(), constants = {}, ...options } = {}) {
  const env = createScriptable({
    ...options,
    respond: (url, current) => github.respond(url) ?? (options.respond ? options.respond(url, current) : { error: "offline" }),
  });
  await new AsyncFunction(...Object.keys(env.globals), configure(constants))(...Object.values(env.globals));
  const widget = env.widget ?? env.presented;
  return { env, widget, texts: textsOf(widget), log: env.logs.join("\n"), github };
}

// Телефон: файли, Keychain і сповіщення спільні для всіх запусків.
function createPhone(github, defaults = {}) {
  const shared = { files: new Map(), keychain: new Map(), phone: { pending: [] } };
  const folder = `/documents/${defaults.folder ?? "ewidget-loader"}`;
  return {
    ...shared,
    github,
    run: (options = {}) => runLoader({ github, ...shared, ...defaults, ...options }),
    state: (name = "state.json") => JSON.parse(shared.files.get(`${folder}/${name}`)),
    setState: (change) => {
      const state = { ...JSON.parse(shared.files.get(`${folder}/state.json`)), ...change };
      for (const name of ["state.json", "state.backup.json"]) shared.files.set(`${folder}/${name}`, JSON.stringify(state));
    },
    modules: () => [...shared.files.keys()].filter((name) => name.startsWith(`${folder}/module-`)),
    path: (name) => `${folder}/${name}`,
    snapshot: () => ({ files: Object.assign(new Map(shared.files), { folders: new Set(shared.files.folders) }), keychain: new Map(shared.keychain), phone: { pending: [...shared.phone.pending] } }),
  };
}

const minutes = (count) => count * 60000;

module.exports = { runLoader, createGithub, createPhone, makeModule, loaderSource, realModule, minutes };
