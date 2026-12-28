import {validateSteps} from './pipeline.js';
/** Browser-local numeric data import and project validation. No network or dependencies. */
const MAX_ROWS = 50000;
const MAX_COLUMNS = 100;
const MAX_INPUT_LENGTH = 25 * 1024 * 1024;
const numericPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const missingPattern = /^(?:n\/?a|null|nan|--?|—)$/i;

function numberValue(value) {
  const text = String(value ?? '').trim();
  if (!text || missingPattern.test(text)) return { value: null, invalid: false };
  if (!numericPattern.test(text)) return { value: null, invalid: true };
  const number = Number(text);
  return Number.isFinite(number) ? { value: number, invalid: false } : { value: null, invalid: true };
}

function detectDelimiter(text) {
  const candidates = [',', '\t', ';'];
  const counts = candidates.map(() => []);
  let current = [0, 0, 0];
  let quoted = false;
  for (let i = 0; i < Math.min(text.length, 64000); i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') i++;
      else quoted = !quoted;
    } else if (!quoted && (char === '\n' || char === '\r')) {
      if (current.some(Boolean)) current.forEach((count, index) => counts[index].push(count));
      current = [0, 0, 0];
      if (char === '\r' && text[i + 1] === '\n') i++;
      if (counts.some(values => values.length >= 20)) break;
    } else if (!quoted) {
      const index = candidates.indexOf(char);
      if (index >= 0) current[index]++;
    }
  }
  if (current.some(Boolean)) current.forEach((count, index) => counts[index].push(count));
  let best = null;
  let bestScore = 0;
  counts.forEach((values, index) => {
    const positive = values.filter(value => value > 0);
    if (!positive.length) return;
    const frequencies = new Map();
    for (const value of positive) frequencies.set(value, (frequencies.get(value) || 0) + 1);
    let consistency = 0;
    for (const frequency of frequencies.values()) consistency = Math.max(consistency, frequency);
    const score = consistency * 10 + positive.length + Math.min(positive[0], 10) / 20;
    if (score > bestScore) { best = candidates[index]; bestScore = score; }
  });
  return best;
}

function readRecords(text, delimiter, keepGaps) {
  if (!delimiter) {
    const lines = text.trim().split(/\r\n|\n|\r/).filter(line => keepGaps || line.trim());
    if (lines.length > MAX_ROWS + 1) throw new Error(`单次最多导入 ${MAX_ROWS.toLocaleString('en-US')} 行数据，请拆分文件后再试。`);
    return lines.map(line => {
      const values=line.trim().split(/\s+/);
      if(/^\d{4}[\/-]\d{1,2}[\/-]\d{1,2}$/.test(values[0])&&readTimestamp(values[1]))
        return [values[0]+' '+values[1],...values.slice(2)];
      return values;
    });
  }
  const records = [];
  let row = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;
  const finishField = () => {
    row.push(field.trim());
    if (row.length > MAX_COLUMNS) throw new Error(`单次最多导入 ${MAX_COLUMNS} 列数据。`);
    field = '';
    closedQuote = false;
  };
  const finishRow = () => {
    finishField();
    if (row.some(value => value !== '')||keepGaps===true||keepGaps!==false&&row.length>1) records.push(row);
    if (records.length > MAX_ROWS + 1) throw new Error(`单次最多导入 ${MAX_ROWS.toLocaleString('en-US')} 行数据，请拆分文件后再试。`);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closedQuote = true; }
      } else field += char;
    } else if (char === '"' && field.trim() === '' && !closedQuote) {
      quoted = true;
      field = '';
    } else if (char === delimiter) finishField();
    else if (char === '\r' || char === '\n') {
      finishRow();
      if (char === '\r' && text[i + 1] === '\n') i++;
    } else if (closedQuote && char.trim()) {
      throw new Error('CSV 引号后的内容格式不正确，请检查分隔符或双引号。');
    } else field += char;
  }
  if (quoted) throw new Error('CSV 中有未闭合的双引号，请检查文件后重试。');
  if (field !== '' || row.length) finishRow();
  return records;
}

function columnNames(header, count) {
  const used = new Set();
  return Array.from({ length: count }, (_, index) => {
    const base = (String(header?.[index] ?? '').trim() || (index === 0 ? 'X' : `Y${index}`)).slice(0, 120);
    let name = base;
    let suffix = 2;
    while (used.has(name)) name = `${base} (${suffix++})`;
    used.add(name);
    return name;
  });
}

/** Import comma-, tab-, semicolon-, or whitespace-separated numeric columns. */
export function parseDelimited(text, name = '导入数据.csv', options = {}) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('文件内容为空，请导入至少两列、两行数值数据。');
  if (text.length > MAX_INPUT_LENGTH) throw new Error('文件过大，请使用 25 MB 以内的文本数据文件。');
  const content = text.replace(/^\uFEFF/, '');
  const requestedDelimiter = options.delimiter ?? 'auto';
  if (!['auto', ',', ';', '\t', 'whitespace'].includes(requestedDelimiter)) throw new Error('不支持所选的分隔符。');
  const delimiter = requestedDelimiter === 'auto' ? detectDelimiter(content) : requestedDelimiter === 'whitespace' ? null : requestedDelimiter;
  return parseMatrix(readRecords(content.trimEnd(), delimiter,options.preserveGaps!==false),name,{...options,preserveGaps:options.preserveGaps!==false});
}

/** Share header detection and numeric conversion with the Excel importer. */

// Timestamp conversion always has an explicit unit. Calendar timestamps use
// UTC arithmetic (no locale-dependent Date.parse and no daylight-saving jump).
function readTimestamp(value){
  const match=String(value??'').trim().match(/^(?:(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T])?(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?Z?$/);
  if(!match)return null;
  const [,year,month,day,hour,min,sec,frac]=match;
  if(+hour>23||+min>59||+sec>59)return null;
  const when=year?new Date(Date.UTC(+year,+month-1,+day)):null;
  if(when&&(when.getUTCFullYear()!==+year||when.getUTCMonth()!==+month-1||when.getUTCDate()!==+day))return null;
  return {calendar:!!year,utc:match[0].endsWith('Z'),label:match[0],day:when?when.getTime()/1000:0,seconds:+hour*3600+ +min*60+ +sec+Number('0.'+(frac||0))};
}
// The offset is added to the model X values. Clock-only stamps have no
// date, so a nearest-day difference is offered for manual review only.
export function compareTimeOrigins(reference,model){
  const a=readTimestamp(reference),b=readTimestamp(model);
  if(!a||!b)return null;
  if(a.calendar!==b.calendar||a.utc!==b.utc)return {offset:null,note:'日期或时区标记不一致，需手动核对时间原点。'};
  let d=(b.day-a.day)+(b.seconds-a.seconds);
  if(!a.calendar){
    if(Math.abs(d)===43200)return {offset:null,note:'只含时刻且相差 12 小时，请先确认日期。'};
    if(d>43200)d-=86400;
    if(d< -43200)d+=86400;
  }
  return {offset:+d.toFixed(9),note:a.calendar?'请核对两台设备是否同步。':'无日期，按相差不足 12 小时估算，请核对跨日情况。'};
}

function elapsedTime(records,options,warnings){
  if(!records.length||options.timeMode==='numeric')return;
  const present=records.slice(0,24).map(r=>r[0]).filter(v=>String(v??'').trim()!=='');
  const stamps=present.map(readTimestamp).filter(Boolean);
  if(options.timeMode!=='elapsed'&&(stamps.length<2||stamps.length<present.length-1))return;
  const header=options.headerMode!=='no'&&readTimestamp(records[0][0])===null;
  let origin=null,prev=null,dayOffset=0,errors=0;
  for(let i=0;i<records.length;i++){
    const row=records[i],stamp=readTimestamp(row[0]);
    if(!stamp){
      if(!i&&header)continue;
      if(String(row[0]??'').trim()!=='')errors++;
      records[i]=[null,...row.slice(1)];continue;
    }
    if(!origin)origin=stamp;
    if(origin.calendar!==stamp.calendar)throw Error('首列混用了有日期和无日期的时间，请先统一格式。');
    if(origin.utc!==stamp.utc)throw Error('首列时间的 UTC 标记不一致，请先统一时区。');
    if(prev&&!origin.calendar&&prev.seconds-stamp.seconds>43200)dayOffset+=86400;
    const elapsed=dayOffset+(stamp.day-origin.day)+(stamp.seconds-origin.seconds);
    records[i]=[+elapsed.toFixed(9),...row.slice(1)];prev=stamp;
  }
  if(!origin)throw Error('第一列没有识别到时间，请使用 hh:mm:ss.sss 或 YYYY-MM-DD hh:mm:ss.sss。');
  if(header)records[0]=['相对时间 (s)',...records[0].slice(1)];
  else if(options.headerMode!=='no')records.unshift(['相对时间 (s)',...records[0].slice(1).map((_,i)=>'Y'+(i+1))]);
  warnings.push('时间已转为以 '+origin.label+' 为零点的秒数。'+(dayOffset?'检测到时钟跨午夜，已累计日期。':'')+(errors?errors+' 个时间值无效，已留空。':''));
  return origin.label;
}
function prepareTable(matrix,options){
  const warnings=[];
  const blank=r=>r.every(v=>v===null||v===undefined||String(v).trim()==='');
  const manual=options.skipRows!==undefined&&options.skipRows!==''&&options.skipRows!==null;
  let skip=manual?Number(options.skipRows):0;
  if(!Number.isInteger(skip)||skip<0||skip>50000)throw Error('跳过行数必须是 0 到 50000 之间的整数。');
  if(!manual&&options.headerMode!=='no'){
    // Only discard clear instrument preambles. The preview reports the count.
    for(;skip<Math.min(100,matrix.length-2);skip++){
      const row=matrix[skip], populated=row.filter(v=>String(v??'').trim()!=='');
      if(populated.length>1||row.length>1&&populated.length===1&&(String(row[0]??'').trim()===''||matrix[skip+1]?.some(v=>numberValue(v).value!==null))||populated.length&&(!numberValue(populated[0]).invalid||readTimestamp(populated[0])))break;
    }
  }
  if(options.decimal===',')matrix=matrix.map(row=>row.map(v=>typeof v==='string'&&/^[+-]?(?:\d+,\d*|,\d+)(?:e[+-]?\d+)?$/i.test(v.trim())?v.replace(',','.'):v));
  if(skip)warnings.push('已跳过前 '+skip+' 条记录，可用导入选项调整。');
  let records=matrix.slice(skip);
  while(records.length&&blank(records.at(-1)))records.pop();
  const start=records.findIndex(row=>!blank(row));if(start>0)records=records.slice(start);
  if(options.preserveGaps===false)records=records.filter(r=>!blank(r));
  if(records.length>2&&options.headerMode!=='no'&&options.units!=='none'){
    const unitRow=records[1],unitPattern=/^(?:[\[(]?(?:s|ms|μs|us|ns|min|h|rad|deg|°|℃|°C|K|m|mm|cm|km|g|kg|V|mV|A|mA|W|kW|N|N·m|rpm|MPa|kPa|Pa|Hz|kHz|MHz|%|1|无量纲|秒|毫秒|米)(?:[\/·](?:s|h|min|m|kg|rad|°)(?:\^?2|²)?)?[\])]?)$/i;
    const items=unitRow.map(v=>String(v??'').trim()).filter(Boolean);
    const automatic=records[0].some(v=>numberValue(v).invalid)&&items.length>0&&items.every(v=>unitPattern.test(v))&&items.some(v=>numberValue(v).invalid);
    if(options.units==='second'||automatic){
      records[0]=records[0].map((v,i)=>{
        const u=String(unitRow[i]??'').trim().replace(/^[\[(]|[\])]$/g,'');
        return u?String(v??'').trim()+' ('+u+')':v;
      });
      records.splice(1,1);warnings.push('第二行单位已合并到列名。');
    }
  }
  const timeOrigin=elapsedTime(records,options,warnings);
  const gaps=records.filter(blank).length;
  if(gaps)warnings.push('保留 '+gaps+' 个空行作为分段，曲线不会跨行连接。');
  return {records,warnings,timeOrigin};
}

export function parseMatrix(matrix, name = '导入数据', options = {}) {
  if (!Array.isArray(matrix) || matrix.some(row => !Array.isArray(row))) throw new Error('数据表格式不正确，请使用按行排列的表格。');
  if (matrix.length > MAX_ROWS + 1) throw new Error(`单次最多导入 ${MAX_ROWS.toLocaleString('en-US')} 行数据，请拆分文件后再试。`);
  const {records,warnings,timeOrigin}=prepareTable(matrix,options);
  if (!records.length) throw new Error('没有找到可绘制的数据。');
  const headerMode = options.headerMode ?? 'auto';
  if (!['auto', 'yes', 'no'].includes(headerMode)) throw new Error('表头模式格式不正确。');
  const first = records[0];
  const firstHasText = first.some(value => numberValue(value).invalid);
  const laterHasNumber = records.slice(1, 8).some(row => row.some(value => numberValue(value).value !== null));
  // A numeric first coordinate remains data even if one of its Y cells is bad.
  // Numeric table headers remain available through the explicit header switch.
  const firstCoordinateIsNumeric = numberValue(first[0]).value !== null;
  const hasHeader = headerMode === 'yes' || headerMode === 'auto' && firstHasText && laterHasNumber && !firstCoordinateIsNumeric;
  const rawRows = hasHeader ? records.slice(1) : records;
  const columnCount = records.reduce((max, row) => Math.max(max, row.length), 0);
  if (columnCount < 2) throw new Error('至少需要两列数据：一列 X 坐标和一列 Y 数值。支持逗号、制表符、分号或空格分隔。');
  if (columnCount > MAX_COLUMNS) throw new Error(`单次最多导入 ${MAX_COLUMNS} 列数据。`);
  if (rawRows.length < 2) throw new Error('至少需要两行数值数据才能绘图。');
  if (rawRows.length > MAX_ROWS) throw new Error(`单次最多导入 ${MAX_ROWS.toLocaleString('en-US')} 行数据，请拆分文件后再试。`);
  let invalidCount = 0;
  let missingCount = 0;
  let numericCount = 0;
  let shortRows = 0;
  const rows = rawRows.map(rawRow => {
    if (rawRow.length < columnCount) shortRows++;
    return Array.from({ length: columnCount }, (_, index) => {
      const parsed = numberValue(rawRow[index]);
      if (parsed.invalid) invalidCount++;
      if (parsed.value === null) missingCount++;
      else numericCount++;
      return parsed.value;
    });
  });
  if (!numericCount) throw new Error('没有找到有效数值，请检查数据格式和分隔符。');
  const populatedColumns = Array.from({ length: columnCount }, (_, index) => rows.some(row => row[index] !== null)).filter(Boolean).length;
  if (populatedColumns < 2) throw new Error('至少两列中需要包含有效数值，才能指定 X 和 Y 数据。');
  if (!hasHeader) warnings.push(headerMode === 'no' ? '已按无表头数据处理，列名为 X、Y1、Y2…' : '未检测到表头，已自动命名为 X、Y1、Y2…');
  if (invalidCount) warnings.push(`${invalidCount} 个非数值单元格已作为缺失值保留，不会转换为 0。`);
  if (missingCount) warnings.push(`共 ${missingCount} 个缺失值；绘图时对应位置会断开。`);
  if (shortRows) warnings.push(`${shortRows} 行列数不足，已在行末补充缺失值。`);
  return { dataset: { name: String(name).slice(0, 240), ...(timeOrigin?{timeOrigin}:{}), ...(/^(?:\d+_模拟_|模拟示例_)/.test(String(name))?{synthetic:true}:{}), columns: columnNames(hasHeader ? first : null, columnCount), rows }, warnings };
}

/** A deterministic, representative three-series experiment, including subtle detail. */
export function makeDemoDataset() {
  const rows = [];
  for (let index = 0; index <= 150; index++) {
    const time = index / 5;
    const ramp = z => 1/(1+Math.exp(-z));
    const volts = [0,1,2].map(i=>{
      const rise = ramp((time-9-i)*1.5);
      const fall = ramp((time-21-i*.8)*1.15);
      return +(.42+.38*i+(1.5+.74*i)*(rise-.75*fall)+.095*Math.sin(1.65*time+i)+.03*Math.cos(time*5)).toFixed(4);
    });
    rows.push([time,...volts]);
  }
  return { name: '模拟示例_电路响应.csv', synthetic:true, columns: ['时间 (s)', '通道 A', '通道 B', '通道 C'], rows };
}

function csvField(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function datasetToCSV(dataset) {
  if (!dataset || !Array.isArray(dataset.columns) || !Array.isArray(dataset.rows)) throw new Error('数据表格式不正确。');
  return '\uFEFF' + [dataset.columns, ...dataset.rows].map(row => row.map(csvField).join(',')).join('\r\n');
}

function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }

function projectText(value, fallback, label, limit = 500) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || value.length > limit) throw new Error(`${label}格式不正确。`);
  return value;
}

function projectBoolean(value, fallback, label) {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw new Error(`${label}格式不正确。`);
  return value;
}

function projectChoice(value, fallback, choices, label) {
  if (value === undefined) return fallback;
  if (!choices.includes(value)) throw new Error(`${label}不受支持。`);
  return value;
}

function projectNumber(value, fallback, min, max, label) {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value) || value < min || value > max) throw new Error(`${label}需在 ${min}–${max} 之间。`);
  return value;
}

function projectBound(value, fallback = '') {
  if (value === undefined) return fallback;
  if (typeof value === 'string' && value.trim() === '') return '';
  if ((typeof value !== 'number' && typeof value !== 'string') || !numericPattern.test(String(value).trim()) || !Number.isFinite(Number(value))) throw new Error('坐标范围必须为有效数值或留空。');
  return Number(value);
}

function projectBounds(value) {
  const bounds = Object.fromEntries(['xMin', 'xMax', 'yMin', 'yMax'].map(key => [key, projectBound(value[key])]));
  for (const axis of ['x', 'y']) {
    const lo = bounds[`${axis}Min`], hi = bounds[`${axis}Max`];
    if (lo !== '' && hi !== '' && lo >= hi) throw new Error('坐标范围起点必须小于终点。');
  }
  return bounds;
}

/** Validate and normalize external JSON, retaining only supported project fields. */
// Independent Y layers keep their own scales, while the top one is edited
// through the standard axis controls. No expressions or markup are stored.
function validatePaper(p, hex, integer, positiveStep) {
  if(!isRecord(p)) throw new Error('论文版式配置无效。');
  const num=(key,def,lo,hi)=>projectNumber(p[key],def,lo,hi,'论文版式参数 '+key);
  const flag=(key,def)=>projectBoolean(p[key],def,'论文版式选项 '+key);
  const label=(key,def)=>projectText(p[key],def,'论文图文字',240);
  const layers=p.layers??[{}], nodes=p.nodes??[];
  if(!Array.isArray(layers)||layers.length<1||layers.length>4||!layers.every(isRecord))throw new Error('论文图需要 1–4 个 Y 图层。');
  if(!Array.isArray(nodes)||nodes.length>100||!nodes.every(isRecord))throw new Error('预测节点最多 100 个。');
  const options={
    id:label('id',''),label:label('label','论文图'),
    kind:projectChoice(p.kind,'trace',['trace','broken','prediction','rmse','stage','interval','deviation','node','control','response','loss','comparison'],'论文类型'),
    left:num('left',15,0,65),right:num('right',5,0,65),top:num('top',5,0,65),bottom:num('bottom',16,0,65),
    yTitleX:num('yTitleX',3.6,0,100),xTitleY:num('xTitleY',94,0,100),
    tickLength:num('tickLength',10,0,40),showTicks:flag('showTicks',true),
    exponent:integer(p.exponent,0,-12,12,'Y 轴数量级'),breakGap:num('breakGap',44,10,150),
    bridgeGrid:flag('bridgeGrid',true),restartMarkers:flag('restartMarkers',false),markerInset:num('markerInset',0,0,49),
    legendColumns:integer(p.legendColumns,1,1,6,'图例列数'),legendSample:num('legendSample',66,8,200),
    legendHeight:num('legendHeight',0,0,100),legendWidth:num('legendWidth',0,0,100),
    layerLabels:flag('layerLabels',false),
    italic:flag('italic',true),mirror:flag('mirror',true),
    bandColor:hex(p.bandColor,'#70b9ea','区间填色'),bandOpacity:num('bandOpacity',.41,0,1),
    bandLabel:label('bandLabel','20%–80%分位区间'),bandShow:flag('bandShow',true),
    coverage:flag('coverage',false),coverageLabel:label('coverageLabel','覆盖率'),
    outside:flag('outside',false),outsideLabel:label('outsideLabel','区间外观测点'),
    outsideColor:hex(p.outsideColor,'#d51c24','越界点颜色'),outsideSize:num('outsideSize',9,1,36),
    nodeColor:hex(p.nodeColor,'#d8181e','节点颜色'),nodeFont:num('nodeFont',20,6,72),
    nodeSize:num('nodeSize',11,1,50),nodeGuides:flag('nodeGuides',true),guideColor:hex(p.guideColor,'#919191','引导线颜色'),
    layers:layers.map(l=>{
      const {yMin,yMax}=projectBounds(l);
      return {yMin,yMax,yStep:positiveStep(l.yStep,'图层刻度间隔'),first:projectBound(l.first),
        height:projectNumber(l.height,100,.1,1000,'图层权重'),gap:projectNumber(l.gap,0,0,100,'图层间隔'),
        label:projectText(l.label,'','图层名称')};
    }),
    nodes:nodes.map((n,i)=>({
      x:projectNumber(n.x,0,-Number.MAX_VALUE,Number.MAX_VALUE,'节点 X'),panel:integer(n.panel,0,0,layers.length-1,'节点图层'),
      label:projectText(n.label,'节点'+(i+1),'节点文字',150),offset:projectNumber(n.offset,-24,-300,300,'节点标注偏移')
    }))
  };
  if(options.left+options.right>=90||options.top+options.bottom>=90)throw new Error('论文图留白过大，请减小边距。');
  return options;
}

export function validateProject(value) {
  if (!isRecord(value)) throw new Error('项目文件格式不正确。');
  const hex = (v, fallback, label) => {const c=v===undefined?fallback:v;if(typeof c!=='string'||!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(c))throw new Error(`${label}必须为十六进制颜色。`);return c.length===4?'#'+[...c.slice(1)].map(ch=>ch+ch).join(''):c;};
  const integer = (v, fallback, lo, hi, label) => {const n=projectNumber(v,fallback,lo,hi,label);if(!Number.isInteger(n))throw new Error(`${label}必须为整数。`);return n;};
  const positiveStep = (v,label) => {const n=projectBound(v);if(n!==''&&n<=0)throw new Error(`${label}必须大于 0 或留空。`);return n;};
  if (value.schemaVersion !== 1) throw new Error('不支持此项目版本，请使用简图导出的版本 1 项目文件。');
  const dataset = value.dataset;
  if (!isRecord(dataset) || !Array.isArray(dataset.columns) || !Array.isArray(dataset.rows)) throw new Error('项目缺少有效的数据表。');
  if (dataset.columns.length < 2 || dataset.columns.length > MAX_COLUMNS) throw new Error(`项目数据表需包含 2–${MAX_COLUMNS} 列。`);
  if (dataset.columns.some(column => typeof column !== 'string' || column.length > 500)) throw new Error('项目列名格式不正确。');
  if (dataset.rows.length < 2 || dataset.rows.length > MAX_ROWS) throw new Error(`项目数据表需包含 2–${MAX_ROWS.toLocaleString('en-US')} 行。`);
  if (dataset.rows.some(row => !Array.isArray(row) || row.length !== dataset.columns.length || row.some(cell => cell !== null && (typeof cell !== 'number' || !Number.isFinite(cell))))) throw new Error('项目中包含不合法的数值或列数不一致的数据行。');
  const datasetName = projectText(dataset.name, '导入数据', '项目数据名称');
  const errorColumn = (v,label) => v===undefined||v===null||v===''?null:integer(v,null,0,dataset.columns.length-1,label);
  if (!Array.isArray(value.series) || value.series.length > 30 || value.series.length === 0) throw new Error('项目需包含 1–30 条曲线。');
  const seriesIds = new Set();
  const normalizedSeries = value.series.map((series, index) => {
    if (!isRecord(series) || !Number.isInteger(series.xColumn) || !Number.isInteger(series.yColumn) || series.xColumn < 0 || series.yColumn < 0 || series.xColumn >= dataset.columns.length || series.yColumn >= dataset.columns.length) throw new Error('项目曲线引用了不存在的数据列。');
    const id = series.id ?? `import-series-${index + 1}`;
    if (typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(id) || seriesIds.has(id)) throw new Error('曲线标识需为不重复的字母、数字、下划线或短横线。');
    seriesIds.add(id);
    let color = series.color ?? ['#347c9c', '#d97559', '#579b87', '#a492b3', '#d7b56d', '#596a79'][index % 6];
    if (typeof color !== 'string' || !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) throw new Error('曲线颜色需为有效的 3 位或 6 位十六进制颜色。');
    if (color.length === 4) color = '#' + [...color.slice(1)].map(char => char + char).join('');
    return {
      id, name: projectText(series.name, dataset.columns[series.yColumn], '曲线名称'),
      xColumn: series.xColumn, yColumn: series.yColumn, color,
      width: projectNumber(series.width, 2.2, .1, 20, '曲线线宽'),
      markerSize: projectNumber(series.markerSize, 6, 0, 30, '曲线标记大小'),
      visible: projectBoolean(series.visible, true, '曲线可见性'),
      dash: projectChoice(series.dash, 'solid', ['solid', 'dashed', 'dotted', 'dashdot'], '曲线线型'),
      marker: projectChoice(series.marker, ['circle', 'square', 'triangle', 'diamond'][index % 4], ['circle', 'square', 'triangle', 'diamond', 'none'], '曲线标记'),
      axis: projectChoice(series.axis,'left',['left','right'],'曲线 Y 轴'),
      panel: integer(series.panel,0,0,3,'子图编号'),
      opacity: projectNumber(series.opacity,1,0,1,'曲线透明度'),
      fill: projectBoolean(series.fill,false,'曲线填充'),
      fillOpacity: projectNumber(series.fillOpacity,.12,0,1,'填充透明度'),
      markerFill: projectChoice(series.markerFill,'white',['white','series'],'标记填充'),
      markerEvery: integer(series.markerEvery,0,0,50000,'标记间隔'),
      ...(value.paper ? {
        markerOffset: integer(series.markerOffset,0,0,50000,'首个标记偏移'),
        markerStroke: projectNumber(series.markerStroke,1.5,.1,12,'标记边线宽度'),
        legendRank: integer(series.legendRank,index+1,0,99,'图例顺序'),
        paperRole: projectChoice(series.paperRole,'normal',['normal','lower','upper','center','observed','nominal'],'曲线用途'),
      } : {}),
      xErrorColumn: errorColumn(series.xErrorColumn,'X 误差列'),
      yErrorColumn: errorColumn(series.yErrorColumn,'Y 误差列'),
      yErrorMinusColumn: errorColumn(series.yErrorMinusColumn,'负向 Y 误差列'),
      yErrorPlusColumn: errorColumn(series.yErrorPlusColumn,'正向 Y 误差列'),
      errorStyle: projectChoice(series.errorStyle,'none',['none','bars','band'],'误差显示方式'),
      errorCap: projectNumber(series.errorCap,5,0,20,'误差棒端帽宽度'),
    };
  });
  for (const key of ['axes', 'legend', 'inset', 'axisBreak', 'figure', 'layout']) {
    if (value[key] !== undefined && !isRecord(value[key])) throw new Error(`项目 ${key} 配置格式不正确。`);
  }
  const axes = value.axes || {};
  const legend = value.legend || {}, inset = value.inset || {}, axisBreak = value.axisBreak || {};
  const positions = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'custom'];
  const figure=value.figure||{},layout=value.layout||{};
  if(layout.panelNames!==undefined&&(!Array.isArray(layout.panelNames)||layout.panelNames.length>4))throw new Error('子图名称需为最多 4 项的文字列表。');
  const extraAxes={};
  for(const axis of ['x','y','y2']){
    extraAxes[axis+'Scale']=projectChoice(axes[axis+'Scale'],'linear',['linear','log'],`${axis} 轴比例`);
    extraAxes[axis+'Reverse']=projectBoolean(axes[axis+'Reverse'],false,`${axis} 轴反向`);
    extraAxes[axis+'Step']=positiveStep(axes[axis+'Step'],`${axis} 轴主刻度间隔`);
    extraAxes[axis+'Format']=projectChoice(axes[axis+'Format'],'auto',['auto','fixed','scientific'],`${axis} 轴数字格式`);
    const lo=projectBound(axes[axis+'Min']),hi=projectBound(axes[axis+'Max']);
    if(lo!==''&&hi!==''&&lo>=hi)throw new Error('坐标范围起点必须小于终点。');
    if(extraAxes[axis+'Scale']==='log'&&((lo!==''&&lo<=0)||(hi!==''&&hi<=0)))throw new Error('对数坐标范围必须大于 0。');
    if(axis==='y2'){extraAxes.y2Min=lo;extraAxes.y2Max=hi;}
  }
  const annotationIds=new Set();
  if(value.annotations!==undefined&&(!Array.isArray(value.annotations)||value.annotations.length>100))throw new Error('注释列表最多支持 100 个对象。');
  const annotations=(value.annotations||[]).map((n,i)=>{
    if(!isRecord(n))throw new Error('注释对象格式不正确。');
    const id=n.id??`annotation-${i+1}`;if(typeof id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(id)||annotationIds.has(id))throw new Error('注释标识必须合法且不重复。');annotationIds.add(id);
    return {id,type:projectChoice(n.type,'text',['text','arrow','line','rect','hline','vline','bracket'],'注释类型'),text:projectText(n.text,'','注释文字',1000),x:projectNumber(n.x,50,0,100,'注释 X'),y:projectNumber(n.y,50,0,100,'注释 Y'),x2:projectNumber(n.x2,70,0,100,'注释 X2'),y2:projectNumber(n.y2,60,0,100,'注释 Y2'),value:projectNumber(n.value,0,-Number.MAX_VALUE,Number.MAX_VALUE,'参考线数值'),color:hex(n.color,'#333333','注释颜色'),fontSize:projectNumber(n.fontSize,16,6,72,'注释字号'),width:projectNumber(n.width,1.5,.1,10,'注释线宽'),dash:projectChoice(n.dash,'solid',['solid','dashed','dotted'],'注释线型'),fill:n.fill===undefined||n.fill==='none'?'none':hex(n.fill,'#ffffff','注释填充'),panel:integer(n.panel,0,0,3,'注释子图'),axis:projectChoice(n.axis,'left',['left','right'],'注释 Y 轴'),angle:projectNumber(n.angle,0,0,360,'注释旋转角度')};
  });
  const from = projectBound(axisBreak.from, 10), to = projectBound(axisBreak.to, 14);
  const breakEnabled = projectBoolean(axisBreak.enabled, false, '断轴开关');
  if (breakEnabled && (from === '' || to === '' || from >= to)) throw new Error('断轴范围需要两个有效数值，且起点必须小于终点。');
  return {
    schemaVersion: 1,
    ...(value.steps===undefined?{}:{steps:validateSteps(value.steps)}),
    ...(value.paper===undefined?{}:{paper:validatePaper(value.paper,hex,integer,positiveStep)}),
    projectName: projectText(value.projectName, datasetName, '项目名称'),
    dataset: { name: datasetName, ...(typeof dataset.tableKey==='string'&&dataset.tableKey?{tableKey:dataset.tableKey.slice(0,180)}:{}), ...(typeof dataset.timeOrigin==='string'&&readTimestamp(dataset.timeOrigin)?{timeOrigin:dataset.timeOrigin.trim()}:{}), ...(dataset.synthetic===true?{synthetic:true}:{}), columns: dataset.columns, rows: dataset.rows },
    series: normalizedSeries,
    chartType: projectChoice(value.chartType, 'line-scatter', ['line', 'scatter', 'line-scatter', 'bar'], '项目图表类型'),
    title: projectText(value.title, '', '项目标题'),
    template: projectChoice(value.template, 'custom', ['classic', 'minimal', 'contrast', 'scatter', 'mono', 'bar', 'custom'], '模板'),
    palette: projectChoice(value.palette, 'journal', ['journal', 'nature', 'accessible', 'reference', 'mono', 'vivid'], '配色'),
    axes: {
      ...projectBounds(axes),
      ...extraAxes,
      xLabel: projectText(axes.xLabel, dataset.columns[normalizedSeries[0].xColumn], 'X 轴标题'),
      yLabel: projectText(axes.yLabel, normalizedSeries.length === 1 ? normalizedSeries[0].name : '数值', 'Y 轴标题'),
      fontFamily: projectText(axes.fontFamily, 'Times New Roman', '图表字体'),
      fontSize: projectNumber(axes.fontSize, 18, 6, 72, '坐标字号'),
      grid: projectBoolean(axes.grid, true, '网格线开关'),
      minorTicks: projectBoolean(axes.minorTicks, true, '次刻度开关'),
      frame: projectBoolean(axes.frame, true, '坐标边框开关'),
      y2Label: projectText(axes.y2Label,'Y₂','右 Y 轴标题'),
      digits: integer(axes.digits,2,0,10,'数字小数位'),
      titleSize: projectNumber(axes.titleSize,21,6,96,'图标题字号'),
      labelSize: projectNumber(axes.labelSize,20,6,72,'坐标标题字号'),
      axisWidth: projectNumber(axes.axisWidth,1.1,.2,6,'坐标线宽'),
      tickDirection: projectChoice(axes.tickDirection,'in',['in','out','both'],'刻度方向'),
      tickColor: hex(axes.tickColor,'#384149','刻度颜色'),
      axisColor: hex(axes.axisColor,'#384149','坐标颜色'),
      // Older paper projects kept sub-grid and shadow options inside paper.
      majorGrid:projectBoolean(axes.majorGrid,true,'主网格开关'),
      gridStyle:projectChoice(axes.gridStyle,'solid',['solid','dashed','dotted','dashdot'],'主网格线型'),
      gridColor:hex(axes.gridColor,'#a3a7ab','主网格颜色'),
      gridWidth:projectNumber(axes.gridWidth,1.05,.1,5,'主网格线宽'),
      minorGrid:projectBoolean(axes.minorGrid??value.paper?.minorGrid,true,'副网格开关'),
      minorGridStyle:projectChoice(axes.minorGridStyle,'dashed',['solid','dashed','dotted','dashdot'],'副网格线型'),
      minorColor:hex(axes.minorColor??value.paper?.minorColor,'#c0c4c8','副网格颜色'),
      minorWidth:projectNumber(axes.minorWidth??value.paper?.minorWidth,value.paper?1:.85,.1,8,'副网格线宽'),
      minorCount:integer(axes.minorCount,1,1,9,'副刻度数量'),
      minorDash:projectNumber(axes.minorDash,value.paper?1.6:2.7,.4,25,'副网格虚线段长'),
      minorGap:projectNumber(axes.minorGap,value.paper?2.6:3.6,.4,25,'副网格虚线间隙'),
      emphasizeZero:projectBoolean(axes.emphasizeZero,false,'零线加深'),
      zeroColor:hex(axes.zeroColor,'#5a5a5a','零线颜色'),
      zeroWidth:projectNumber(axes.zeroWidth,1.6,.1,6,'零线线宽'),
      titleColor:hex(axes.titleColor,'#26323a','图标题颜色'),labelColor:hex(axes.labelColor,'#252b31','坐标标题颜色'),
      xLabelOffset:projectNumber(axes.xLabelOffset,0,-50,50,'X 标题偏移'),yLabelOffset:projectNumber(axes.yLabelOffset,0,-50,50,'Y 标题偏移'),y2LabelOffset:projectNumber(axes.y2LabelOffset,0,-50,50,'右 Y 标题偏移'),
    },
    legend: {
      show: projectBoolean(legend.show, true, '图例开关'),
      border: projectBoolean(legend.border, true, '图例边框'),
      borderWidth:projectNumber(legend.borderWidth,value.paper?2.15:1.25,.1,8,'图例边框线宽'),
      shadow:projectBoolean(legend.shadow,(legend.shadowSize??value.paper?.legendShadow)!==0,'图例阴影开关'),
      shadowSize:projectNumber(legend.shadowSize??value.paper?.legendShadow,value.paper?7:5,0,40,'图例阴影偏移'),
      shadowColor:hex(legend.shadowColor,'#000000','图例阴影颜色'),
      shadowOpacity:projectNumber(legend.shadowOpacity,1,0,1,'图例阴影不透明度'),
      position: projectChoice(legend.position, 'top-left', positions, '图例位置'),
      fontSize: projectNumber(legend.fontSize,16,6,48,'图例字号'),
      background: hex(legend.background,'#ffffff','图例背景'),
      opacity: projectNumber(legend.opacity,1,0,1,'图例背景透明度'),
      x: projectNumber(legend.x,5,0,100,'图例 X'),y:projectNumber(legend.y,5,0,100,'图例 Y'),
      textColor:hex(legend.textColor,'#30383d','图例文字颜色'),borderColor:hex(legend.borderColor,'#000000','图例边框颜色'),
    },
    inset: {
      ...projectBounds(inset),
      enabled: projectBoolean(inset.enabled, false, '局部放大开关'),
      position: projectChoice(inset.position, 'top-right', positions, '局部放大位置'),
      width: projectNumber(inset.width,30,10,80,'局部图宽度'),height:projectNumber(inset.height,30,10,80,'局部图高度'),
      x:projectNumber(inset.x,65,0,100,'局部图 X'),y:projectNumber(inset.y,8,0,100,'局部图 Y'),
      title:projectText(inset.title,'局部放大','局部图标题'),
    },
    axisBreak: { enabled: breakEnabled, from, to },
    figure:{widthMM:projectNumber(figure.widthMM,90,20,500,'图宽（mm）'),heightMM:projectNumber(figure.heightMM,62,20,500,'图高（mm）'),dpi:integer(figure.dpi,600,72,1200,'导出 DPI'),background:hex(figure.background,'#ffffff','页面背景')},
    layout:{mode:projectChoice(layout.mode,'single',['single','vertical','grid'],'子图布局'),shareX:projectBoolean(layout.shareX,false,'共享 X 范围'),panelLabels:projectBoolean(layout.panelLabels,true,'子图编号'),panelNames:Array.from({length:4},(_,i)=>projectText(Array.isArray(layout.panelNames)?layout.panelNames[i]:undefined,`(${String.fromCharCode(97+i)})`,'子图名称',100))},
    annotations,
  };
}
