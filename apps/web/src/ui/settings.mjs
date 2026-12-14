import {providerHelp,setupPrivacy,preferredModel} from '../../../../packages/hub/setup-help.mjs';
const base = "http://127.0.0.1:19350/settings";
const prefKey = "kokora-ui-preferences";
import {mountControls}from '../../../../packages/hub/input/ui.mjs';
export function applyPreferences() {
  let p = {};
  try {
    p = JSON.parse(localStorage.getItem(prefKey) || "{}");
  } catch {}
  document.body.style.setProperty(
    "--wb-font-scale",
    [100, 110, 125].includes(p.font) ? p.font / 100 : 1,
  );
  document.body.toggleAttribute(
    "data-wb-reduce-motion",
    p.reduceMotion === true,
  );
  return {
    font: [100, 110, 125].includes(p.font) ? p.font : 100,
    reduceMotion: p.reduceMotion === true,
  };
}
const messages = {
  INVALID_CREDENTIAL: "请填写8～8192个字符的 API Key；保存不会自动验证服务商鉴权。",
  INVALID_PROVIDER: "所选服务商标识无效，请重新选择。",
  PICKER_TIMEOUT: "选择文件夹或程序已超时，请重新打开后选择。原设置未改变。",
  PICKER_FAILED: "系统选择器未完成，请重新选择或直接填写路径。原设置未改变。",
  PICKER_BUSY: "系统选择器已打开，请先完成当前选择。",
  SETTINGS_REFRESH_REQUIRED:
    "配置刷新未完全确认，新任务已暂停。请正常重开工作台，再核对当前设置；不要假定旧值或新值已全面生效。",
  ACTIVE_TASK: "请先等待或停止当前 AI 任务，再保存设置。",
  HUB_TASK_STATE_UNKNOWN: "当前执行状态无法确认，配置保持不变；请保留执行详情，不要强制结束未知进程。",
  ACTIVITY_UNKNOWN: "无法确认所有运行任务的状态，已保留原配置。",
  CONFIG_BUSY: "配置或任务正在提交，请稍后再试。",
  INVALID_DIRECTORY: "请选择存在且可写的文件夹。",
  INVALID_GODOT: "请选择有效的 Godot 程序。",
  GODOT_VERSION_INCOMPATIBLE:
    "检测到的版本与当前已锁运行时不兼容，原路径保持不变。",
  MODEL_NOT_FOUND: "模型不存在。",
  AUTH_NOT_CONFIGURED: "请先在此处配置所选服务商的 API Key。",
  CAPABILITY_MISMATCH: "当前开发链需要文字和工具调用能力。",
  RUNTIME_OFFLINE: "OpenCode 未启动，无法读取实际配置。",
  SETTINGS_OPERATION_FAILED:
    "操作未完成，请核对路径或运行状态；原有效配置予以保留。",
  AUTH_FAILED: "认证失败",
  PROVIDER_CAPACITY_BLOCKED: "提供商容量不足，请稍后自行重试。",
  NETWORK_FAILED: "网络失败",
  AUTH_SUCCESS: "认证成功，文字响应已验证。",
  PROVIDER_ERROR: "提供商返回异常。",
};
async function settingsRequest(endpoint, action, body) {
  const r = await fetch(endpoint + (action ? "/" + action : ""), {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const value = await r.json();
  if (!r.ok) throw Error(messages[value.error] || value.error);
  return value;
}
function showProviderHelp(container,id,configured) {
  const help=providerHelp(id);container.replaceChildren(el("summary","申请 Key 与官方计费帮助"));
  container.append(el("p",setupPrivacy),el("p",help.copy));
  const links=el("div",undefined,{class:"setup-links"});
  for(const [label,url]of help.links)links.append(el("a",label,{href:url,target:"_blank",rel:"noopener noreferrer"}));
  container.append(links);container.open=!configured;
}
function el(tag, text, attrs = {}) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}
export async function mountSettings(container, { projectId, endpoint = base, visibleSections, hubMode = false, initialSection = 0, initialProvider }) {
  const request = (action, body) => settingsRequest(endpoint, action, body);
  container.replaceChildren();
  const root = el("div", undefined, { class: "wb-settings" }),
    nav = el("nav", undefined, { "aria-label": "设置分类" }),
    content = el("section"),
    status = el("p", "正在读取本机配置…", {
      role: "status",
      "aria-live": "polite",
      class: "wb-settings-status",
    });
  root.append(nav, content);
  container.append(root);
  content.append(status);
  let state,
    tab = initialSection,
    dirty = false,
    busy = false;
  let refreshModelStatus=()=>{};
  const groups = [
    "常规",
    "AI模型",
    "引擎与试玩",
    null,
    "外观与操作",
    "高级与诊断",
    "控制",
  ];
  async function load() {
    const r = await fetch(
      endpoint + "?projectId=" + encodeURIComponent(projectId || ""),
    );
    const next = await r.json();
    if (!r.ok) throw Error(messages[next.error] || next.error);
    state = next;
  }
  function notice(text) {
    status.textContent = text;
  }
  function note(text) {
    content.append(el("p", text, { class: "wb-settings-note" }));
  }
  function field(label, node) {
    const wrap = el("label", undefined, { class: "wb-settings-field" });
    wrap.append(el("span", label), node);
    content.append(wrap);
    return node;
  }
  function input(value, type = "text") {
    const n = el("input", undefined, { type });
    n.value = value || "";
    n.oninput = () => {
      dirty = true;
      notice("未保存修改");
    };
    return n;
  }
  function button(label, fn, primary = false) {
    const b = el("button", label, {
      type: "button",
      ...(primary ? { class: "wb-settings-save" } : {}),
    });
    b.onclick = fn;
    content.append(b);
    return b;
  }
  async function save(action, body) {
    if (busy) return;
    busy = true;
    content.setAttribute("aria-busy", "true");
    content
      .querySelectorAll("input,select,button")
      .forEach((n) => (n.disabled = true));
    notice("正在校验并保存…");
    try {
      const result = await request(action, body);
      dirty = false;
      await load();
      refreshModelStatus();
      notice(
        result.refreshRequired
          ? (action==='credential'&&body.remove?"已移除本地凭据；运行时刷新未确认，请正常重开后核对。":"已保存到原生存储；部分运行时刷新未确认，请正常重开后核对。")
          : action==='credential'&&body.remove
            ? '已移除当前 Provider 的原生凭据。'+(result.credential?.status==='CONFIGURED'?'其他凭据来源仍可用，见当前来源；未删除其他来源。':'')
            : "已保存" +
              (action === "model" || action === "credential"
                ? "；保存不代表模型能力已验证。"
                : "。"),
      );
      if (
        action === "model" &&
        content.querySelector('input[type="password"]')?.value
      ) {
        dirty = true;
        notice("模型已保存；新 Key 仍是未保存修改。");
      }
      return result;
    } catch (e) {
      notice("保存失败：" + e.message);
    } finally {
      busy = false;
      content.removeAttribute("aria-busy");
      content
        .querySelectorAll("input,select,button")
        .forEach((n) => (n.disabled = false));
    }
  }
  async function pick(kind, target) {
    try {
      const result = await (window.kokoraHubDesktop?window.kokoraHubDesktop.pick(kind):request("pick", { kind }));
      if (result.path) {
        target.value = result.path;
        target.dispatchEvent(new Event("input"));
      }
    } catch (e) {
      notice(e.message);
    }
  }
  function render() {
    content.replaceChildren(el("h3", groups[tab]), status);
    notice("当前配置已读取；尚未执行保存。");
    dirty = false;
    [...nav.children].forEach((b) => {
      b.disabled = false;
      b.setAttribute("aria-current", Number(b.dataset.section) === tab ? "page" : "false");
    });
    if (tab === 0) {
      const dir = field(
        "默认新项目位置",
        input(state.general.defaultProjectsRoot),
      );
      button("选择文件夹", () => pick("folder", dir));
      note("保存后，新游戏使用这个目录；已有工程、素材和会话不会移动。");
      button("保存常规设置", () => save("general", { path: dir.value }), true);
      note("语言：简体中文");
      note(
        hubMode ? "工程与会话沿用现有保存机制；这里不会写入游戏。记住窗口布局与位置的设置尚未实现。" : "现有画布和设计状态沿用自动保存；保存设计不等于应用到 Godot。最近位置开关与 Magic Canvas 草稿设置尚未实现。",
      );
    } else if (tab === 1) {
      const providers = state.ai.providers,
        provider = el("select"),
        model = el("select");
      for (const p of providers)
        provider.append(el("option", p.name || p.id, { value: p.id }));
      provider.value = (providers.some(p=>p.id===initialProvider)?initialProvider:null) || state.ai.model?.split("/")[0] || providers[0]?.id || "";
      initialProvider=undefined;
      field("Provider", provider);
      field("Model", model);
      const capabilities = el("p", "", { class: "wb-settings-note" });
      let refreshCredential=()=>{};
      const actualModel=el("p","",{class:"wb-settings-note"});
      const officialHelp=el("details",undefined,{class:"setup-help"});
      content.append(actualModel,capabilities,officialHelp);
      // Save-flow hints (display only): a standing reminder while a Key is configured but no model is saved, and the "next step" line right under the Key buttons after "保存新 Key" succeeded.
      const bannerStyle = "margin:8px 0;padding:10px 12px;border-left:4px solid #e0a040;background:rgba(224,160,64,.12);border-radius:6px;font-weight:600";
      const banner = el("p", "提醒：Key 已配置，但还没有保存模型，AI 现在还不能连接。请在下面第③步选好模型，点“保存模型”。", { class: "wb-settings-banner", role: "status", style: bannerStyle });
      banner.hidden = true;
      const keyHint = el("p", "Key 已保存。下一步：选择模型并点“保存模型”，AI 才能连接。", { class: "wb-settings-next-step", role: "status", style: bannerStyle });
      keyHint.hidden = true;
      function models(preserve) {
        model.replaceChildren();
        for (const m of state.ai.providers.find((p) => p.id === provider.value)
          ?.models || [])
          model.append(el("option", m.name || m.id, { value: m.id }));
        const actual=state.ai.providers.find(p=>p.id===provider.value);
        model.value = actual?.models.some(m=>m.id===preserve)?preserve:preferredModel(actual,state.ai.model);
        if (!model.value && model.options.length) model.selectedIndex = 0;
        caps();
      }
      function caps() {
        const p = state.ai.providers.find((p) => p.id === provider.value),
          m = p?.models.find((m) => m.id === model.value);
        capabilities.textContent =
          "原生凭据状态：" +
          (p?.credential?.status==='UNKNOWN'?"待确认":p?.configured ? "已配置" : "尚未配置") +
          "。提供商声明：" +
          ["text", "tool_call", "image_input"]
            .map((k) => k + " " + (m?.declared[k] ? "支持" : "不支持"))
            .join(" · ") +
          "。本机：尚未对当前设置验证；历史图片证据不自动继承。";
        actualModel.textContent='当前实际模型：'+(state.ai.model||'尚未选择')+(state.ai.model?'（AI 正在用这个模型）':'（还没有保存过模型，AI 现在不能连接；请点“保存模型”）')+(state.ai.model!==provider.value+'/'+model.value?'；当前表单选择尚未保存。':'');
        banner.hidden = !(p?.configured && !state.ai.model);
        showProviderHelp(officialHelp,provider.value,p?.configured);
        refreshCredential();
      }
      refreshModelStatus=()=>models(model.value);
      models();
      provider.onchange = () => {
        models();
        dirty = true;
        notice("未保存修改");
      };
      model.onchange = () => {
        caps();
        dirty = true;
        notice("未保存修改");
      };
      note(
        "凭据状态由 OpenCode 报告；不会读取或显示已有 Key。一个任务只绑定一个模型；运行中禁止切换或更新凭据。模型变更会安全刷新空闲执行器，不更换会话。",
      );
      button(
        "保存模型",
        async () => {
          const saved = await save("model", { model: provider.value + "/" + model.value });
          if (saved) { keyHint.hidden = true; plannerUi.refill(); }
          return saved;
        },
        true,
      );
      button("测试连接", async () => {
        if (busy) return;
        if (dirty) {
          notice("请先保存模型，再测试当前已保存配置。");
          return;
        }
        if (
          !confirm(
            "将向当前提供商发送一次不含项目资料的最小文字请求，可能产生少量费用。工具和图像能力不在这次测试中。继续？",
          )
        )
          return;
        busy = true;
        notice("正在测试；不自动重试…");
        try {
          const r = await request("test", { confirmCost: true });
          notice(
            (messages[r.status] || r.status) +
              " 费用：" +
              (r.cost == null ? "未知" : "US$" + r.cost) +
              "；重试 " +
              r.retry +
              "。工具/图像仍未验证。",
          );
        } catch (e) {
          notice(e.message);
        } finally {
          busy = false;
        }
      });
      // Planner model: same provider as the saved executor model; "follow" (empty) keeps the old behaviour.
      const plannerUi = {};
      {
        const plannerModel = el("select", undefined, { "aria-label": "策划师模型" });
        // options come from the SAVED executor model's provider; refilled after "保存模型" so a first-time user sees them without reopening the page
        const refill = () => {
          const executorProvider = state.ai.model?.split("/")[0],
            options = state.ai.providers.find((p) => p.id === executorProvider)?.models || [],
            keep = plannerModel.value || state.ai.plannerModel || "";
          plannerModel.replaceChildren(el("option", "跟随执行模型", { value: "" }));
          for (const m of options) plannerModel.append(el("option", m.name || m.id, { value: executorProvider + "/" + m.id }));
          plannerModel.value = options.some((m) => executorProvider + "/" + m.id === keep) ? keep : "";
        };
        refill();
        plannerUi.refill = refill;
        field("策划师模型", plannerModel);
        note("只在上面这个服务商的模型里选；默认跟随执行模型。所选模型不可用时，策划师自动改用执行模型并提示。不新增服务商和凭据。");
        let savedPlanner = plannerModel.value;
        const mark = el("span", "尚未保存", { style: "color:#e0a040;font-weight:600;margin-left:8px" }), result = el("p", "", { class: "wb-settings-note", role: "status", style: "color:#4bbf9f;font-weight:600;margin:6px 0" });
        mark.hidden = true;
        plannerModel.onchange = () => { mark.hidden = plannerModel.value === savedPlanner; result.textContent = ""; };
        button("保存策划师模型", async () => {
          const saved = await save("planner-model", { model: plannerModel.value });
          if (saved) { savedPlanner = plannerModel.value; mark.hidden = true; result.textContent = "策划师模型已保存：" + (plannerModel.value ? plannerModel.selectedOptions[0].textContent : "跟随执行模型") + "。"; }
        });
        plannerUi.select = plannerModel; plannerUi.mark = mark; plannerUi.result = result;
      }
      const detail = el("section"),
        sum = el("h4", "API Key"),credentialState=el("p","",{class:"wb-settings-note",role:"status"});
      detail.append(sum,credentialState);
      const key = el("input", undefined, {
          type: "password",
          autocomplete: "new-password",
          "aria-label": "新的 API Key",
          placeholder: "填写新的 API Key（已有凭据不会回填）",
        }),
        update = el("button", "保存新 Key", { type: "button" }),
        remove = el("button", "移除当前 Provider 凭据", { type: "button" });
      detail.append(
        el(
          "p",
          "仅转交 OpenCode 原生凭据接口；影响后续使用此 Provider 的任务。",
        ),
        key,
        update,
        remove,
        keyHint,
      );
      content.insertBefore(detail,actualModel);
      refreshCredential=()=>{
        const p=state.ai.providers.find(p=>p.id===provider.value),c=p?.credential;
        const status=c?.status||(p?.configured?'CONFIGURED':'NOT_CONFIGURED');
        const source={api:'原生凭据存储',env:'环境变量',config:'原生配置',custom:'运行时或其他来源'}[c?.source]||'原生运行时';
        credentialState.textContent=status==='UNKNOWN'?'凭据状态待刷新确认，请正常重开后核对。':status==='CONFIGURED'?'•••••••• · '+(c?.source==='api'?'已保存':'已配置')+' · '+source+'；尚未验证 API 鉴权。':'尚未配置';
      };
      refreshCredential();
      key.oninput = () => {
        dirty = true;
        notice("新 Key 未保存；仅点击“保存新 Key”后交给 OpenCode。");
      };
      update.onclick = async () => {
        if (busy) return;
        if (!confirm("确认更新所选 Provider 的原生凭据？不会进行模型调用。"))
          return;
        try {
          const result = await save("credential", {
            provider: provider.value,
            key: key.value,
          });
          if (result) keyHint.hidden = false;
          if (result && provider.value + "/" + model.value !== state.ai.model) {
            dirty = true;
            notice("凭据已保存；模型选择仍未保存。");
          }
        } finally {
          key.value = "";
        }
      };
      remove.onclick = async () => {
        if (
          busy ||
          !confirm("移除后，该 Provider 的后续任务将无法使用此凭据。确认移除？")
        )
          return;
        const result=await save("credential", { provider: provider.value, remove: true });if(result)key.value="";
      };
      {
        const head = (n, t) => el("h4", n + " " + t, { class: "wb-settings-step", style: "margin:18px 0 6px" }),
          labelOf = (n) => n.closest("label"),
          buttons = [...content.querySelectorAll("button")],
          byText = (t) => buttons.find((b) => b.textContent === t),
          row = el("div", undefined, { style: "display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0" }),
          credNote = [...content.children].find((e) => /凭据状态由 OpenCode 报告/.test(e.textContent)),
          plannerNote = [...content.children].find((e) => /只在上面这个服务商的模型里选/.test(e.textContent)),
          group = el("section", undefined, { class: "wb-settings-planner", style: "margin:16px 0;padding:10px 12px;border:1px solid var(--line,#394351);border-radius:8px" });
        row.append(byText("保存模型"), byText("测试连接"));
        group.append(el("p", "策划师模型是可选的，不改动时默认跟随执行模型；选了别的模型后需要点“保存策划师模型”才生效。", { class: "wb-settings-note" }), labelOf(plannerUi.select), byText("保存策划师模型"), plannerUi.mark, plannerUi.result, plannerNote);
        content.replaceChildren(content.children[0], content.children[1], banner,
          head("①", "选择服务商"), labelOf(provider),
          head("②", "填写 API Key，点“保存新 Key”"), detail,
          head("③", "选择模型，点“保存模型”（保存好 Key 之后，还要保存模型，AI 才能连接）"), labelOf(model), row, actualModel,
          group, capabilities, officialHelp, credNote);
        caps();
      }
    } else if (tab === 2) {
      const exe = field("Godot 程序", input(state.godot.configuredExecutable));
      button("选择程序", () => pick("godot", exe));
      note("当前实际检测：" + (state.godot.version || state.godot.status));
      note(
        "仅保存兼容的本机程序；不下载、不升级，也不更改项目引擎要求。试玩仍使用现有受管理启动/停止行为，聚焦窗口偏好未实现。",
      );
      button(
        "保存并检测",
        async () => {
          const r = await save("godot", { path: exe.value });
          if (r) notice("已保存，实际版本：" + r.version);
        },
        true,
      );
    } else if (tab === 4) {
      note(
        "深石墨与克制青绿视觉保持不变。以下偏好即时保存，仅影响 KOKORA 界面，不缩放画布内容或游戏。",
      );
      const p = applyPreferences(),
        font = el("select");
      for (const n of [100, 110, 125])
        font.append(el("option", n + "%", { value: n }));
      font.value = String(hubMode ? 100 : p.font);
      font.disabled = hubMode;
      field("界面字号", font);
      if (hubMode) note("Hub 使用已验收的固定字号；此处字号缩放尚未接入，当前不可编辑。窗口正常跟随 Windows 系统缩放。");
      const motion = input("", "checkbox");
      motion.checked = p.reduceMotion;
      field("减少动态", motion);
      const change = () => {
        try {
          localStorage.setItem(
            prefKey,
            JSON.stringify({
              font: hubMode ? p.font : Number(font.value),
              reduceMotion: motion.checked,
            }),
          );
          applyPreferences();
          dirty = false;
          notice("已保存并生效");
        } catch {
          notice("保存失败：浏览器存储不可用。");
        }
      };
      font.onchange = change;
      motion.onchange = change;
      note("当前没有持久化面板布局重置功能，不提供空按钮。");
    } else if(tab===6){
      void mountControls(content,projectId);
    } else {
      note(
        "只读诊断来自当前运行时，不包含凭据或完整配置。MCP 状态不等于游戏已经保存或试玩成功。",
      );
      content.append(el("pre", JSON.stringify(state.diagnostics, null, 2)));
      button("复制脱敏诊断", async () => {
        try {
          await navigator.clipboard.writeText(
            JSON.stringify(state.diagnostics, null, 2),
          );
          notice("已复制脱敏诊断");
        } catch {
          notice("复制失败，请在开发者详情中手动选择。");
        }
      });
    }
  }
  groups.forEach((name, i) => {
    if(!name)return;
    if(visibleSections&&!visibleSections.includes(i))return;
    const b = el("button", name, { type: "button", "data-section": String(i) });
    b.disabled = true;
    b.onclick = () => {
      if (busy) return;
      if (dirty && !confirm("放弃此组未保存修改？")) return;
      tab = i;
      render();
    };
    nav.append(b);
  });
  try {
    await load();
    render();
  } catch (e) {
    notice("读取配置失败：" + e.message + "。未执行保存；请返回页面后重新打开设置。");
  }
}
