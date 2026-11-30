const fs = require("fs");
const path = require("path");

const DDD_PATH = path.join(__dirname, "ddd.js");

const SYNC_TARGETS = [
  { owner: "88lll88", repo: "000", filePath: "ddd.js" },
  { owner: "88lll88", repo: "888", filePath: "ddd.js" },
  { owner: "88ll88", repo: "888", filePath: "ddd.js" },
  { owner: "88l88", repo: "888", filePath: "ddd.js" },
];

function getTaiwanDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year").value;
  const m = parts.find((p) => p.type === "month").value;
  const d = parts.find((p) => p.type === "day").value;
  return `${y}-${m}-${d}`;
}

function getTaiwanTime() {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Taipei",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());
}

function loadDddState() {
  const raw = fs.readFileSync(DDD_PATH, "utf8");
  const ndayMatch = raw.match(/var\s+Nday\s*=\s*['"]([^'"]+)['"]/);
  const arrMatch = raw.match(/var\s+ddd\s*=\s*(\[[\s\S]*?\n\]);/);
  const currentNday = ndayMatch[1];
  const currentDdd = Function(`"use strict"; return (${arrMatch[1]});`)();
  return { currentNday, currentDdd };
}

function buildDddContent(nextNday, nextDdd) {
  const rows = nextDdd.map((row) => JSON.stringify(row)).join(",\n");
  return (
    `var Nday = '${nextNday}';\n` +
    `var ddd = [\n${rows}\n];\n\n` +
    `if (typeof module !== 'undefined' && module.exports) {\n` +
    `  module.exports = { getNday: () => Nday, setNday: (v) => { Nday = v; }, ddd };\n` +
    `}\n`
  );
}

function saveDddState(nextNday, nextDdd) {
  const content = buildDddContent(nextNday, nextDdd);
  fs.writeFileSync(DDD_PATH, content, "utf8");
  return content;
}

async function fetchHtml(url) {
  const res = await fetch(url);
  return await res.text();
}

async function syncRemoteDdd(target, content, message) {
  const token = process.env.GH_SYNC_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) {
    throw new Error("缺少 GH_SYNC_TOKEN 或 GITHUB_TOKEN 環境變數");
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "539-ddd-sync-script",
  };

  const apiUrl = `https://api.github.com/repos/${target.owner}/${target.repo}/contents/${target.filePath}`;
  const getRes = await fetch(apiUrl, { headers });
  if (!getRes.ok) {
    const errText = await getRes.text();
    throw new Error(`讀取 ${target.owner}/${target.repo}/${target.filePath} 失敗 (${getRes.status}): ${errText}`);
  }
  const fileInfo = await getRes.json();

  const putBody = {
    message,
    content: Buffer.from(content, "utf8").toString("base64"),
    sha: fileInfo.sha,
  };

  const putRes = await fetch(apiUrl, {
    method: "PUT",
    headers,
    body: JSON.stringify(putBody),
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`更新 ${target.owner}/${target.repo}/${target.filePath} 失敗 (${putRes.status}): ${errText}`);
  }

  console.log(`已同步：${target.owner}/${target.repo}/${target.filePath}`);
}

async function syncAllTargets(content, actionLabel) {
  const msg = `chore: ${actionLabel} (${getTaiwanDate()} ${getTaiwanTime()})`;
  for (const target of SYNC_TARGETS) {
    try {
      await syncRemoteDdd(target, content, msg);
    } catch (err) {
      console.error(err.message);
    }
  }
}

async function updateFirst(Uday, rUday, ddd) {
  const html = await fetchHtml("https://www.pilio.idv.tw/lto539/list.asp");

  const tdayMatch = html.match(/Tday\s*=\s*new\s+Date\(["'](\d{4})\/(\d{1,2})\/(\d{1,2})/);
  const nextNday = `${tdayMatch[1]}-${tdayMatch[2].padStart(2, "0")}-${tdayMatch[3].padStart(2, "0")}`;

  const pattern = new RegExp(
    "今彩539中獎號碼[\\s\\S]*?" + rUday + "[\\s\\S]*?((?:\\d\\d,&nbsp;){4}\\d\\d)"
  );
  const r = html.match(pattern);
  const balls = r[1].trim().split(",&nbsp;");
  const UdayNums = [Uday, balls, getTaiwanTime()];
  ddd.unshift(UdayNums);

  return { nextNday, UdayNums };
}

async function updateLast(Uday, ddd) {
  const html = await fetchHtml("http://www.9800.com.tw/");

  const pattern = new RegExp(
    "今彩539[\\s\\S]*?" + Uday + "[\\s\\S]*?(?:[\\s\\S]*?\\d{2}){5}"
  );
  const m = html.match(pattern);
  const balls = [...m[0].matchAll(/<div class=ball_red>(\d{2})<\/div>/g)].map((x) => x[1]);
  const UdayNums = [Uday, balls];
  ddd[0] = UdayNums;

  return UdayNums;
}

async function main() {
  const twWeekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    weekday: "short",
  }).format(new Date());
  if (twWeekday === "Sun") return;

  let { currentNday, currentDdd } = loadDddState();
  const ND = getTaiwanDate();
  const firstRow = currentDdd[0];

  const needFirst = firstRow[0] !== ND && firstRow.length === 2;
  const needLast = firstRow[0] === ND && firstRow.length === 3;

  if (needFirst) {
    const Uday = ND;
    const rUday = Uday.replace(/\d\d(\d\d)-(\d\d)-(\d\d)/, "$2/$3<br>$1");
    const { nextNday, UdayNums } = await updateFirst(Uday, rUday, currentDdd);
    const content = saveDddState(nextNday, currentDdd);
    await syncAllTargets(content, "update first balls");
    console.log("已寫入並同步順球：", UdayNums);
    return;
  }

  if (needLast) {
    const Uday = ND;
    const UdayNums = await updateLast(Uday, currentDdd);
    const content = saveDddState(currentNday, currentDdd);
    await syncAllTargets(content, "update last balls");
    console.log("已替換並同步落球：", UdayNums);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
