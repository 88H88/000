var Uday = ddd.at(0).at(0) !== Nday ? Nday : '';
var rUday = Uday.replace(/\d\d(\d\d)-(\d\d)-(\d\d)/, '$2/$3<br>$1');

async function updateData() {
  if (!Uday) {
    document.body.innerText = '不用更新，Uday 是空的';
    return;
  }

  try {
    document.body.innerText = '正在抓資料中...';
    var url = 'https://allorigins.win' + encodeURIComponent('https://pilio.idv.tw');
    var html = await (await fetch(url)).text();

    var [, y, mon, d] = html.match(/Tday\s*=\s*new\s+Date\("(\d{4})\/(\d{1,2})\/(\d{1,2})/);
    Nday = `${y}-${mon.padStart(2, '0')}-${d.padStart(2, '0')}`;

    var [, nums] = html.match(new RegExp('今彩539中獎號碼.*?' + rUday + '.*?((?:\\d\\d,&nbsp;){4}\\d\\d)', 's'));
    ddd.unshift([Uday, nums.split(',&nbsp;')]);

    var lines = ddd.map(x => `['${x.at(0)}',${JSON.stringify(x.at(1))}]`);
    var result = `var Nday = '${Nday}';\nvar ddd = [\n${lines.join(',\n')}\n];`;

    document.body.innerHTML = `<textarea style="width:100%;height:90vh;font-size:16px">${result}</textarea>`;
  } catch (err) {
    document.body.innerText = '出錯了：' + err.message;
  }
}

updateData();
