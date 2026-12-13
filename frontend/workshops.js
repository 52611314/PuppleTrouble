import { bindTouchRange } from './visuals.js';

// Workshop controls are session-only previews. Never pass project text into the markup builders.
const one = (selector) => document.querySelector(selector);
const icon = (name) => `<span class="symbol" aria-hidden="true">${name}</span>`;
const link = (path, text) => `<a href="#${path}">${text} ${icon('arrow_forward')}</a>`;
const act = (title, result, style = '') =>
  `<button type="button" class="${style}" data-result="${result}">${title}</button>`;
const primary = (title, result, extra = '') => act(title, result, 'primary ' + extra);
const row = (...items) => `<div class="ws-row">${items.join('')}</div>`;
const section = (title, ...items) =>
  `<section class="ws-section"><h2>${title}</h2>${items.join('')}</section>`;
const pick = (label, list) =>
  `<label>${label}<select>${list
    .split('|')
    .map((s) => `<option>${s}</option>`)
    .join('')}</select></label>`;
const toggle = (label, checked = false) =>
  `<label class="ws-switch"><input type="checkbox" ${checked ? 'checked' : ''}>${label}</label>`;
const range = (label, value, max, unit = '', min = 0) =>
  `<label class="ws-range">${label}<output>${value}${unit}</output><input type="range" min="${min}" max="${max}" value="${value}" data-suffix="${unit}"></label>`;
const choices = (label, list) =>
  `<div class="ws-choice" role="group" aria-label="${label}">${list
    .split('|')
    .map((s, i) => `<button aria-pressed="${i === 0}">${s}</button>`)
    .join('')}</div>`;
const facts = (data) =>
  `<dl class="ws-facts">${data.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const flow = (...items) => `<ol class="ws-flow">${items.map((x) => `<li>${x}</li>`).join('')}</ol>`;
const listen = (name) => act('▷ ' + name, '正在模拟试听' + name + '，未输出音频', 'ws-listen');
const tracks = '原声鼓垫|基础伴奏|环境纹理 B01|旋律';
const scope = () =>
  row(
    pick('目标轨道', tracks + '|全部轨道'),
    pick('生效范围', '第 1–4 小节|第 1–2 小节|第 3–4 小节|仅当前事件'),
  );
const beats = (label, pattern) =>
  `<div class="ws-pattern"><strong>${label}</strong><div>${[...pattern].map((v, i) => `<button aria-label="${label} 第 ${i + 1} 拍" aria-pressed="${v === '1'}">${i + 1}</button>`).join('')}</div></div>`;
const chart = (caption, values) =>
  `<figure class="ws-chart"><div aria-hidden="true">${values.map((h) => `<i data-level="${h}"></i>`).join('')}</div><figcaption>${caption}</figcaption></figure>`;
const peaks = [
  12, 28, 55, 90, 68, 42, 31, 22, 18, 10, 8, 14, 46, 74, 53, 39, 31, 21, 12, 6, 8, 15, 34, 60, 36, 21, 14,
  8, 5,
];
const source = '<strong data-source></strong>';
const queue = () =>
  `<progress max="100" value="0"></progress><span class="ws-progress">等待开始</span>${row(...['开始', '取消', '重试'].map((s) => `<button data-job="${s}">${s}</button>`))}`;
const versions = () =>
  section(
    '历史版本',
    pick('选择快照', 'V3 · 加入雨声|V2 · 加入伴奏|V1 · 原声节拍'),
    facts([
      ['当前版本', 'V3'],
      ['变更', '第 3–4 小节 · 纹理轨'],
    ]),
    row(listen('所选版本'), act('恢复版本', '已预览恢复，原版本仍保留')),
  );
const tools = {
  guide: [
    'overview',
    '入门练习',
    '用杯声完成第一段四小节音乐',
    () => [
      section(
        '跟着示例做',
        flow(
          link('recording', '录一声轻敲或载入示例'),
          link('samples', '框选一次敲击，保留片段'),
          link('instruments', '分配到 A，点按鼓垫'),
          link('arrangement', '点亮第 1、5、9、13 拍'),
          link('delivery', '试听并导出 WAV'),
        ),
      ),
      section(
        '练习进度',
        ...['准备原声', '保留一个样本', '试奏鼓垫', '播放四小节', '保存作品'].map((s) => toggle(s)),
        link('assistant/drafts', '尝试两种编配'),
      ),
    ],
  ],
  preferences: [
    'overview',
    '任务与偏好',
    '管理分析范围、离线使用与操作反馈',
    () => [
      section(
        '候选分析',
        pick('允许分析的内容', '当前选区|整段原声'),
        toggle('仅此次允许分析'),
        '<p>预览不会上传音频。撤销后清除本次授权。</p>',
        act('撤销授权', '授权已撤销', 'ws-revoke'),
        queue(),
      ),
      section(
        '本机体验',
        facts([
          ['离线可用', '录音、手动切片、鼓垫、WAV'],
          ['需要连接', '云端分析（尚未接入）'],
        ]),
        toggle('仅在本机处理', true),
        toggle('触控振动'),
        toggle('操作提示音'),
        act('测试反馈', '已模拟振动与提示音'),
      ),
    ],
  ],
  check: [
    'recording',
    '录音检查',
    '先试录，再检查噪声和输入电平',
    () => [
      section(
        '第一次录音',
        flow(
          '在系统提示中允许使用麦克风。',
          '避开风口，先留一秒安静的底噪。',
          '轻敲一次。波形触顶时移远麦克风。',
        ),
        link('recording', '返回试录'),
        source,
        facts([
          ['格式示例', 'WAV · 单声道'],
          ['采样率 / 位深', '44.1 kHz / 16 bit'],
        ]),
      ),
      section(
        '信号诊断',
        chart('示例峰值 −3 dB · 底噪 −48 dB', peaks),
        pick('模拟检测结果', '电平正常|削波过载|音量过低|连续静音|底噪偏高'),
        '<p data-advice>可以开始采集。保留自然尾音。</p>',
        row(act('重新检测', '已刷新示例电平'), link('samples/clean', '清理声音')),
      ),
    ],
  ],
  groups: [
    'samples',
    '切片分组',
    '检查起音、相似片段与推荐样本',
    () => [
      section(
        '自动找起点',
        chart('00.12 s　　01.60 s　　03.04 s', peaks),
        range('检测灵敏度', 65, 100, '%'),
        pick('素材类型', '自动判断|短音采样|环境长音'),
        primary('检测并分组', '识别到 3 组声音，其中 1 处重叠'),
        ...['杯沿 · 轻敲', '杯身 · 重敲', '环境 · 雨声'].map(
          (s, i) =>
            `<details ${i ? '' : 'open'}><summary>${s}</summary><p>推荐 0${i + 1} · 起音清晰，尾音完整</p>${row(listen('代表样本'), pick('代表样本', '01|02|03'), pick('移动到', '保留原组|轻敲|重敲|环境|新建分组'))}</details>`,
        ),
      ),
      section(
        '复核重叠片段',
        facts([['片段 02 / 03', '1.60–1.72 s 重叠']]),
        row(listen('前后各延长 0.2 秒'), choices('重叠处理', '拆开|合并|忽略')),
        pick('力度', '轻|中|重'),
        row(
          act('上一帧', '已向前移动一帧', 'ws-frame'),
          '<output>1.600 s</output>',
          act('下一帧', '已向后移动一帧', 'ws-frame'),
        ),
        row(act('撤销', '已撤销本次微调', 'ws-undo'), primary('确认分组', '已保留三组示例样本')),
        link('instruments/layers', '配置鼓垫力度'),
      ),
    ],
  ],
  clean: [
    'samples',
    '声音清理',
    '原声始终保留，按处理顺序对比效果',
    () => [
      section(
        '清理链',
        source,
        chart('底噪 → 降噪 → 响度统一', peaks),
        toggle('非破坏性降噪', true),
        range('降噪量', 6, 24, ' dB'),
        range('目标响度', -16, -8, ' LUFS', -30),
        toggle('等响度对比', true),
        row(listen('A 原声'), listen('B 处理后')),
      ),
      section(
        '处理记录',
        flow('保留原声', '降噪 · 6 dB', '标准化 · −16 LUFS'),
        row(act('撤销上一步', '已撤销最后一步', 'ws-pop'), act('恢复原声', '已停用处理链', 'ws-reset')),
        primary('保留处理版本', '处理参数已在预览中记录'),
        link('samples/groups', '检查切片与分组'),
      ),
    ],
  ],
  layers: [
    'instruments',
    '力度与映射',
    '为同一按键配置轻重音及尾音',
    () => [
      section(
        '采样层',
        choices('目标鼓垫', 'A|B|C|D'),
        pick('轻击', '杯沿 01|杯身 02|当前片段'),
        pick('重击', '杯身 02|杯沿 01|当前片段'),
        range('力度分界', 72, 126, '', 1),
        row(listen('轻击'), listen('重击')),
      ),
      section(
        '触发与替换',
        pick('尾音', '自然结束|松开停止|淡出'),
        pick('互斥组', '无|组 1|组 2'),
        facts([['已引用', '第 1、4、9 拍']]),
        pick('替换范围', '只影响新演奏|同步替换已有事件|另存独立映射'),
        primary('确认映射', '已预览按键映射及引用范围'),
        link('projects/sources', '追溯原声'),
      ),
    ],
  ],
  pitch: [
    'instruments',
    '音高与音色',
    '确认安全音域，再对比同一乐句',
    () => [
      section(
        '音高检测',
        chart(
          'C4 · 261.6 Hz · 稳定度 92%',
          [
            8, 25, 45, 68, 80, 77, 80, 76, 79, 75, 76, 72, 73, 68, 69, 67, 65, 63, 56, 54, 48, 38, 31, 18,
            10,
          ],
        ),
        pick('检测示例', '稳定 · 可映射|不稳定 · 建议改用鼓垫'),
        '<p data-pitch>安全音域 A3–D♯4，超出范围的键已停用。</p>',
        `<div class="ws-keys">${['G3', 'A3', 'B3', 'C4', 'D4', 'E4'].map((s, i) => `<button ${!i || i === 5 ? 'disabled' : ''} data-result="模拟试听 ${s}">${s}</button>`).join('')}</div>`,
        act('取消移调', '已还原基准音 C4'),
      ),
      section(
        '扩展模式',
        choices('音色模式', '忠于原声|适合旋律|创意变化'),
        range('变化幅度', 32, 100, '%'),
        beats('对比乐句', '10110010'),
        row(listen('A 原声'), listen('B 新音色')),
        primary('保存音色', '已在预览中保存此音色'),
      ),
    ],
  ],
  packs: [
    'instruments',
    '音色包与和弦',
    '浏览本地资源，试配和声',
    () => [
      section(
        '音色资源',
        pick('资源包', '柔音钢琴 · 18 MB|木质打击 · 8 MB|合成贝斯 · 12 MB'),
        facts([
          ['来源', '内置示例库'],
          ['授权', '示例占位 · 发布前核对'],
        ]),
        row(act('下载', '已模拟缓存音色包'), act('移除缓存', '已模拟释放空间'), listen('音色')),
      ),
      section(
        '一键和弦',
        choices('和弦', 'C|Am|F|G'),
        pick('演奏方式', '齐奏|分解|扫弦'),
        row(listen('和弦'), primary('加入伴奏', '已预览写入伴奏轨')),
        link('arrangement/events', '编辑音符'),
      ),
    ],
  ],
  ambient: [
    'instruments',
    '纹理演奏',
    '为环境声单独保留一条变化轨迹',
    () => [
      section(
        'B01 · 环境声',
        chart(
          '雨声 · 循环接缝',
          [
            48, 34, 62, 45, 51, 32, 42, 56, 43, 39, 46, 62, 39, 50, 58, 32, 54, 49, 61, 37, 43, 52, 37,
            43, 47, 53, 34, 48,
          ],
        ),
        row(listen('循环接缝'), toggle('平滑过渡', true)),
        range('颗粒长度', 90, 300, ' ms', 10),
        range('随机偏移', 24, 100, '%'),
        range('释放时间', 480, 2000, ' ms'),
      ),
      section(
        '手势录制',
        '<p>拖动触点改变疏密和明暗，松开后保留轨迹。</p>',
        '<div class="ws-field"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="5,72 30,35 48,59 80,23 94,42"/></svg><i></i></div>',
        row(
          primary('开始录制', '请拖动触点', 'ws-record'),
          act('重录', '已重置轨迹', 'ws-redo'),
          act('放弃', '已丢弃手势', 'ws-clear'),
        ),
        row(listen('轨迹'), act('保留并加入 B01', '手势已保留到示例纹理轨')),
        link('arrangement/tracks', '查看纹理轨'),
      ),
    ],
  ],
  tracks: [
    'arrangement',
    '轨道管理',
    '分别控制原声、伴奏、纹理与旋律',
    () => [
      section(
        '轨道开关',
        ...tracks
          .split('|')
          .map(
            (s, i) =>
              `<div class="ws-track"><strong>0${i + 1}　${s}</strong>${row(toggle('独奏'), toggle('锁定'))}</div>`,
          ),
      ),
      section(
        '添加轨道',
        pick('音源', tracks),
        '<label>名称<input maxlength="24" placeholder="雨夜底声"></label>',
        primary('添加到时间线', '已创建示例轨道', 'ws-add'),
        link('arrangement/events', '编辑事件'),
        link('mixer', '返回调音台'),
      ),
    ],
  ],
  events: [
    'arrangement',
    '事件编辑',
    '选中节拍，调整位置、音高和持续时间',
    () => [
      section(
        '事件片段',
        scope(),
        beats('选中要编辑的拍点', '1001001000101000'),
        row(pick('音高', '原声|C4|D4|E4|G4'), pick('时值', '1 拍|半拍|四分之一拍|2 拍|4 拍')),
        range('移动到第几拍', 4, 16, ' 拍', 1),
        row(
          ...['移动', '复制', '删除', '撤销'].map((s) => act(s, '已模拟' + s + '选中的事件', 'ws-edit')),
        ),
      ),
      section(
        '录入校准',
        pick('节拍量化', '保持自由演奏|四分音符|八分音符|十六分音符'),
        range('量化强度', 70, 100, '%'),
        range('延迟补偿', 0, 250, ' ms', -250),
        row(
          act('点拍校准', '示例测量偏差 24 ms', 'ws-calibrate'),
          primary('应用设置', '示例录入设置已更新'),
        ),
        link('arrangement/tracks', '管理轨道'),
      ),
    ],
  ],
  output: [
    'mixer',
    '输出检查',
    '比较处理前后电平，检查导出余量',
    () => [
      section(
        '主输出',
        chart('L / R　示例峰值 −1.2 dB', peaks),
        toggle('启用限制器', true),
        range('峰值上限', -1, 0, ' dB', -12),
        row(listen('旁通'), listen('处理后')),
      ),
      section(
        '混音检查',
        facts([
          ['原声', '无削波'],
          ['伴奏', '建议降低 2 dB'],
          ['环境声', '尾音 0.48 s'],
        ]),
        link('arrangement/tracks', '独奏与锁定'),
        link('delivery/preflight', '导出前检查'),
      ),
    ],
  ],
  drafts: [
    'assistant',
    '草案对比',
    '先澄清意图，再决定哪些小节要改',
    () => [
      section(
        '你想改变什么？',
        '<blockquote data-intent></blockquote>',
        pick('“轻一点”指什么？', '降低音量|减少击打次数|柔和音色'),
        scope(),
        pick('编辑指令', '调整音量|静音|重复|淡入|淡出'),
        range('变化程度', 30, 100, '%'),
        primary('重新生成两版', '两版节奏已更新', 'ws-generate'),
      ),
      section(
        '对照试听',
        beats('A · 轻敲开场', '10001010'),
        beats('B · 逐步叠加', '10101101'),
        row(listen('A'), listen('B'), listen('原版')),
        choices('采纳版本', 'A 版|B 版'),
        row(toggle('节奏', true), toggle('旋律'), toggle('音量')),
        row(primary('采纳所选部分', '已在预览中采纳所选修改'), act('回退', '已回到上一个示例版本')),
        link('projects/history', '比较历史版本'),
      ),
    ],
  ],
  melody: [
    'assistant',
    '哼唱校对',
    '逐音检查转写结果，修正后再写入旋律轨',
    () => [
      section(
        '短句转写',
        chart(
          '00:04 · 单人哼唱示例',
          [
            10, 32, 51, 46, 29, 17, 45, 72, 68, 31, 13, 64, 94, 85, 63, 25, 51, 67, 58, 26, 18, 39, 52,
            39, 22, 9,
          ],
        ),
        row(act('录制哼唱', '正在模拟录制', 'ws-record'), act('转写音符', '已转写 5 个示例音符')),
        choices('选择音符', 'C4|E4|G4|E4|D4'),
        row(listen('当前音'), listen('整句')),
      ),
      section(
        '修正当前音',
        row(pick('音高', 'C4|D4|E4|F4|G4|A4|B4'), pick('时值', '1 拍|半拍|2 拍')),
        row(act('拆分音符', '已拆分当前音', 'ws-split'), act('确认此音', '已修正当前音高', 'ws-fix')),
        primary('确认旋律', '已模拟写入旋律轨'),
        link('arrangement/events', '进一步编辑'),
      ),
    ],
  ],
  rhythm: [
    'assistant',
    '点拍转节奏',
    '检查拍点并选择落在哪条轨道',
    () => [
      section(
        '拍点预览',
        '<p data-taps></p>',
        beats('点击修正拍点', '10011010'),
        row(
          act('重新点拍', '已清空示例拍点', 'ws-restart'),
          act('点一拍', '已加入拍点', 'ws-tap'),
          listen('节奏'),
        ),
      ),
      section(
        '写入方式',
        scope(),
        pick('对齐方式', '保留原节奏|就近对齐|只修正明显偏差'),
        choices('写入方式', '叠加|替换'),
        primary('转为节奏事件', '已模拟写入节奏事件'),
        link('assistant/drafts', '生成两种草案'),
      ),
    ],
  ],
  sources: [
    'projects',
    '素材溯源',
    '查看引用关系，处理丢失或重复的原声',
    () => [
      section(
        '引用关系',
        source,
        flow('原始录音 · 本机', '片段 01 · 0.00–0.80 秒', '鼓垫 A · 轻击层', '原声轨 · 第 1、4、9 拍'),
        link('samples', '查看原声选区'),
      ),
      section(
        '修复素材',
        pick('检查素材', '雨声.wav · 文件丢失|杯声.wav · 3 处引用'),
        row(act('查找同名文件', '找到 1 个示例匹配'), act('重新关联', '已模拟恢复引用')),
        '<details><summary>删除前检查</summary><p>仍有引用时请先替换或解除关联。预览不会删除本机文件。</p>' +
          pick('处理方式', '保留原文件|替换全部引用|解除引用') +
          act('确认方案', '已模拟检查引用，未删除文件') +
          '</details>',
        link('delivery/credits', '来源与授权'),
      ),
    ],
  ],
  history: [
    'projects',
    '版本与迁移',
    '比较快照或在另一台设备打开工程',
    () => [
      versions(),
      section(
        '版本比较',
        row(pick('基准', 'V1|V2'), pick('对照', 'V3|V2')),
        row(listen('基准'), listen('对照')),
        facts([
          ['差异', '新增伴奏和环境纹理'],
          ['原声', '保持不变'],
        ]),
        toggle('随包附带原声', true),
        row(act('导入工程包', '已模拟校验工程包'), act('导出工程包', '已模拟打包原声和工程')),
      ),
    ],
  ],
  preflight: [
    'delivery',
    '导出前检查',
    '锁定版本，核对峰值、空间和任务记录',
    () => [
      section(
        '交付准备',
        toggle('锁定本次工程快照', true),
        facts([
          ['峰值', '−1.2 dB · 通过'],
          ['预计文件', '1.4 MB'],
          ['可用空间', '1.2 GB'],
          ['原声引用', '3 / 3'],
        ]),
        pick('模拟结果', '检查通过|峰值过高|空间不足|素材丢失'),
        '<p data-advice>可返回导出页生成 WAV。</p>',
        row(act('重新检查', '已刷新预检结果'), link('delivery/credits', '核对来源')),
      ),
      section(
        '导出任务',
        queue(),
        facts([
          ['V3 · WAV', '等待导出'],
          ['V2 · 工程包', '失败 · 空间不足，清理后重试'],
          ['V1 · WAV', '已完成'],
        ]),
        link('delivery', '返回音频导出'),
      ),
    ],
  ],
  credits: [
    'delivery',
    '来源与授权',
    '逐项核对素材使用权并整理作品说明',
    () => [
      section(
        '素材清单',
        source,
        pick('素材', '原始录音|纹理素材|基础乐器包'),
        pick('许可状态', '尚待核实|本人录制|公开许可|已获授权'),
        '<label>作者与来源<input placeholder="姓名、资源库或许可链接"></label>',
        toggle('已确认可用于本次发布'),
        act('记录授权', '已模拟记录来源信息'),
      ),
      section(
        '作品附件',
        '<label>作品说明<textarea rows="4" placeholder="记录使用的声音和创作过程"></textarea></label>',
        row(
          act('生成简介', '已填入示例简介', 'ws-copy'),
          act('导出说明', '已模拟导出作品说明'),
          act('单独导出来源清单', '已模拟导出来源和许可清单'),
        ),
        link('delivery/preflight', '检查交付文件'),
      ),
    ],
  ],
};

// Keep the parent route active in the rail. Instantiate a preview only on first visit.
export function bindWorkshops(names) {
  const pages = new Map();
  for (const parent of Object.keys(names)) {
    const page = one('[data-page="' + parent + '"]');
    const nav = document.createElement('nav');
    nav.className = 'ws-links';
    nav.setAttribute('aria-label', names[parent] + '扩展工具');
    nav.innerHTML = Object.entries(tools)
      .filter(([, t]) => t[0] === parent)
      .map(([key, t]) => link(parent + '/' + key, t[1]))
      .join('');
    page.querySelector('.page-head, .hero').after(nav);
  }
  const analysis = one('#analysis-dialog');
  const runAnalysis = analysis.querySelector('[data-mock]');
  delete runAnalysis.dataset.mock;
  runAnalysis.onclick = () => {
    const tasks = load('preferences');
    tasks.querySelector('select').selectedIndex = analysis.querySelector('select').selectedIndex;
    tasks.querySelector('input').checked = analysis.querySelector('input').checked;
    analysis.querySelector('input').checked = false;
    analysis.close();
    location.hash = 'overview/preferences';
    tasks.querySelector('[data-job="开始"]').click();
  };
  const targets = {
    生成编排草案: 'drafts',
    转写旋律: 'melody',
    录制哼唱: 'melody',
    采纳轻敲开场: 'drafts',
    采纳逐步叠加: 'drafts',
    添加轨道: 'tracks',
    记录纹理手势: 'ambient',
    加入纹理轨: 'ambient',
    原声与移调对比: 'pitch',
    '建立鼓垫 C': 'layers',
    '建立鼓垫 D': 'layers',
    导入可携带工程: 'history',
    导出可携带工程: 'history',
    生成作品文案: 'credits',
    导出作品说明: 'credits',
  };
  for (const b of document.querySelectorAll('[data-mock]')) {
    const key = targets[b.dataset.mock];
    if (!key) continue;
    const label = b.dataset.mock;
    delete b.dataset.mock;
    b.addEventListener('click', () => {
      location.hash = tools[key][0] + '/' + key;
      if (key === 'layers' || label.startsWith('采纳')) {
        const page = load(key);
        const choices = page.querySelectorAll('.ws-choice button');
        choices[
          key === 'layers' ? (label.endsWith('C') ? 2 : 3) : Number(label.includes('叠加'))
        ].click();
      }
    });
  }
  one('#tap-view > div').insertAdjacentHTML('beforeend', row(link('assistant/rhythm', '转为节奏事件')));
  function load(key) {
    if (pages.has(key)) return pages.get(key);
    const [parent, title, desc, render] = tools[key];
    const page = document.createElement('section');
    page.hidden = true;
    page.className = 'workshop';
    page.dataset.page = parent + '/' + key;
    page.setAttribute('aria-labelledby', 'ws-' + key);
    page.innerHTML = `<header><a href="#${parent}">${icon('arrow_forward')}${names[parent]}</a><span>交互预览 · 不写入工程</span></header>
      <h1 id="ws-${key}">${title}</h1><p>${desc}</p>
      <div class="ws-layout">${render().join('')}</div><div class="ws-message" role="status"></div>`;
    one('main').append(page);
    pages.set(key, page);
    bindPreview(page, key);
    return page;
  }
  return (route, key) => {
    if (!Object.hasOwn(tools, key) || tools[key][0] !== route) return null;
    const page = load(key);
    for (const label of page.querySelectorAll('[data-source]'))
      label.textContent = one('#asset').textContent;
    if (key === 'drafts') {
      const [track, bars] = one('#text-view').querySelectorAll('select');
      const [, target, span] = page.querySelectorAll('select');
      if (target && page.dataset.scope !== track.value + bars.value) {
        target.value = track.value;
        span.value = bars.value;
        page.dataset.scope = track.value + bars.value;
      }
      page.querySelector('[data-intent]').textContent =
        one('#text-view textarea').value.trim() || '示例：第三小节开始，伴奏轻一点。';
    }
    if (key === 'rhythm') {
      const count = parseInt(one('#tap-count').textContent, 10);
      page.querySelector('[data-taps]').textContent = count
        ? '已点 ' + count + ' 拍 · 以下为示意节奏'
        : '尚未点拍，先试试示例节奏。';
    }
    return page;
  };
}

function bindPreview(page, key) {
  const find = (s) => page.querySelector(s);
  const all = (s) => [...page.querySelectorAll(s)];
  const message = find('.ws-message');
  let hide,
    timer,
    previous,
    frame = 1600,
    tap = 0;
  const notify = (text) => {
    clearTimeout(hide);
    message.textContent = text;
    hide = setTimeout(() => (message.textContent = ''), 2400);
  };
  const set = (b, v) => b.setAttribute('aria-pressed', String(v));
  const pressed = (b) => b.getAttribute('aria-pressed') === 'true';
  const pattern = all('.ws-pattern button');
  all('[data-level]').forEach((bar, index) => {
    bar.style.setProperty('--level', bar.dataset.level + '%');
    bar.style.setProperty('--i', index);
  });
  const field = find('.ws-field');
  if (key === 'guide') {
    const progress = document.createElement('progress');
    progress.max = 5;
    progress.value = 0;
    all('.ws-section')[1].querySelector('h2').after(progress);
    page.addEventListener('change', () => (progress.value = all('input:checked').length));
  }
  let points = [];
  if (field) {
    const trace = field.querySelector('polyline');
    const dot = field.querySelector('i');
    let origin;
    const move = (e) => {
      if (!field.hasPointerCapture(e.pointerId) || !e.isPrimary) return;
      if (origin) {
        if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) < 7) return;
        points = [];
        origin = null;
      }
      const rect = field.getBoundingClientRect();
      const percent = (v) => Math.max(0, Math.min(100, Math.round(v * 100)));
      const x = percent((e.clientX - rect.left) / rect.width),
        y = percent((e.clientY - rect.top) / rect.height);
      dot.style.left = x + '%';
      dot.style.top = y + '%';
      if (points.length < 500) points.push(x + ',' + y);
      trace.setAttribute('points', points.join(' '));
    };
    field.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      field.setPointerCapture(e.pointerId);
      if (e.pointerType === 'touch') {
        origin = {x:e.clientX, y:e.clientY};
      } else {
        origin = null;
        points = [];
        move(e);
      }
    };
    field.onpointermove = move;
  }
  const paint = (input) => {
    input.previousElementSibling.textContent = input.value + input.dataset.suffix;
    input.style.setProperty(
      '--range-level',
      (100 * (input.value - input.min)) / (input.max - input.min) + '%',
    );
  };
  all('input[type=range]').forEach(input => {
    bindTouchRange(input);
    paint(input);
  });
  page.oninput = (e) => {
    if (e.target.type === 'range') paint(e.target);
  };
  page.onchange = (e) => {
    if (e.target.tagName !== 'SELECT') return;
    const i = e.target.selectedIndex;
    const advice = find('[data-advice]');
    if (advice)
      advice.textContent = (
        key === 'check'
          ? [
              '可以开始采集。保留自然尾音。',
              '远离麦克风或调低输入增益。',
              '靠近声源后重录。',
              '检查麦克风权限与输入设备。',
              '关闭风扇或尝试降噪。',
            ]
          : [
              '可返回导出页生成 WAV。',
              '降低主输出电平后重试。',
              '清理设备存储后重试。',
              '在工程档案中重新关联原声。',
            ]
      )[i];
    if (key === 'pitch') {
      find('[data-pitch]').textContent = i
        ? '音高不稳定，已暂停映射。请尝试鼓垫。'
        : '安全音域 A3–D♯4，超出范围的键已停用。';
      all('.ws-keys button').forEach((b, n) => (b.disabled = !!i || n === 0 || n === 5));
    }
  };
  page.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const has = (c) => b.classList.contains('ws-' + c);
    if (b.closest('.ws-choice')) {
      for (const other of b.parentElement.children) set(other, other === b);
      return;
    }
    if (pattern.includes(b)) {
      previous = pattern.map(pressed);
      set(b, !pressed(b));
      return;
    }
    if (b.dataset.job) {
      const progress = find('progress'),
        label = find('.ws-progress');
      clearInterval(timer);
      if (b.dataset.job === '取消') {
        label.textContent = '已取消 · 可重试';
        return;
      }
      if (key === 'preferences' && !find('input').checked) {
        label.textContent = '请先确认本次分析范围';
        return;
      }
      if (key === 'preferences') find('input').checked = false;
      progress.value = 0;
      label.textContent = '准备中';
      timer = setInterval(() => {
        progress.value += 5;
        label.textContent = progress.value === 100 ? '模拟任务完成' : progress.value + '%';
        if (progress.value === 100) clearInterval(timer);
      }, 160);
      return;
    }
    if (has('revoke')) {
      find('input').checked = false;
      find('[data-job="取消"]').click();
    }
    if (has('frame') || has('undo')) {
      frame = has('undo') ? 1600 : Math.max(0, frame + (b.textContent === '上一帧' ? -1 : 1));
      find('.ws-row output').textContent = (frame / 1000).toFixed(3) + ' s';
    }
    if (has('reset') || has('pop')) {
      const steps = find('.ws-flow');
      if (has('reset')) {
        find('input').checked = false;
        steps.replaceChildren(steps.firstElementChild);
      } else if (steps.children.length > 1) steps.lastElementChild.remove();
    }
    if (has('record') || has('redo') || has('clear')) {
      const record = find('.ws-record');
      const running = has('redo') || (has('record') && !pressed(record));
      set(record, running);
      record.textContent = running ? '结束录制' : '开始录制';
      if (field && (running || has('clear'))) {
        points = [];
        find('polyline').setAttribute('points', '');
      }
      if (has('record') && !running) return notify('已结束模拟录制');
    }
    if (has('listen') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const bars = b.closest('.ws-section').querySelectorAll('.ws-chart i');
      bars.forEach((bar, i) => {
        bar.getAnimations().filter(a => a.id === 'listen').forEach(a => a.cancel());
        bar.animate([{opacity:1},{opacity:.35},{opacity:1}],
          { id:'listen', duration:300, delay:i*22 });
      });
      if (!bars.length) b.animate([{backgroundColor:'#d7c4ef'}, {backgroundColor:'#faf8ff'}],
        {duration:540, easing:'ease-out'});
    }
    if (has('add')) {
      const track = find('.ws-track').cloneNode(true);
      track.querySelector('strong').textContent =
        find('input[maxlength]').value.trim() || find('select').value;
      track.querySelectorAll('input').forEach((x) => (x.checked = false));
      find('.ws-section').append(track);
    }
    if (has('edit')) {
      const before = pattern.map(pressed);
      const target = Number(find('[type=range]').value) - 1;
      const op = b.textContent;
      if (op === '撤销') {
        if (previous) pattern.forEach((p, i) => set(p, previous[i]));
      } else {
        if (!before.includes(true)) return notify('请先点亮一个拍点');
        if (op !== '复制') pattern.forEach((p) => set(p, false));
        if (op !== '删除') set(pattern[target % pattern.length], true);
      }
      previous = before;
    }
    if (has('calibrate')) {
      const input = all('[type=range]').at(-1);
      input.value = -24;
      paint(input);
    }
    if (has('generate')) {
      for (const block of all('.ws-pattern')) {
        const group = block.querySelector('div');
        group.append(group.firstElementChild);
        [...group.children].forEach((item, i) => {
          item.textContent = i + 1;
          item.setAttribute('aria-label', '第 ' + (i + 1) + ' 拍');
        });
      }
    }
    if (has('split') || has('fix')) {
      const note = find('.ws-choice [aria-pressed=true]');
      if (has('fix')) note.textContent = find('select').value;
      else {
        const copy = note.cloneNode(true);
        set(copy, false);
        note.after(copy);
      }
    }
    if (has('restart')) {
      tap = 0;
      pattern.forEach((p) => set(p, false));
    }
    if (has('tap')) set(pattern[tap++ % pattern.length], true);
    if (has('copy')) find('textarea').value = '以日常采样为节拍，结合轻柔伴奏和环境纹理的四小节练习。';
    if (b.dataset.result) notify(b.dataset.result);
  };
}
