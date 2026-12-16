import { randomHex } from "./bytes.mjs";
import { USER_AGENT } from "./constants.mjs";
import { Storage } from "./deps.mjs";

const PREFIX = "SiriLLMResp_";
const INDEX_KEY = "SiriLLMRespIndex";
const MAX_PENDING = 4;

/** 仅匹配需要在 Shadowrocket 上走两段式响应桥接的 POST 请求 */
const BRIDGE_URL = /^https:\/\/((?:prod-yabuli|oauth2-open)\.qianwen\.com)\//i;

/**
 * 当前请求是否需要走 Shadowrocket 两段式桥接（POST 的 http-request 本地响应在 Shadowrocket 2.2.93 上会回显请求体）。
 * @returns {string} 命中的主机名；不需要桥接时返回空字符串
 */
export function bridgeHost() {
	if (String(globalThis.$request?.method ?? "").toUpperCase() !== "POST") return "";
	return BRIDGE_URL.exec(String(globalThis.$request?.url ?? ""))?.[1] ?? "";
}

/**
 * Stage 1：把原本要在 http-request 阶段返回的本地响应暂存到持久化存储，
 * 并把当前 POST 请求改写为发往同主机无害空路径的空请求（不含用户提问、照片或原 Authorization），
 * 由 Stage 2（http-response）取回暂存内容并交还给客户端。
 * @param {{status:number,headers?:Record<string,string>,body:string}} response 本地响应
 * @param {string} host 同主机名
 * @returns {{url:string,headers:Record<string,string>,body:string}|null} 改写后的请求；写入失败时返回 null
 */
export function stashResponse(response, host) {
	if (typeof response?.body !== "string") return null;
	const rid = randomHex(16);
	const key = `${PREFIX}${rid}`;
	if (Storage.setItem(key, { status: response.status ?? 200, headers: response.headers ?? {}, body: response.body }) === false) return null;
	const existing = Storage.getItem(INDEX_KEY, []);
	const keys = Array.isArray(existing) ? existing.filter(item => typeof item === "string" && item !== key) : [];
	keys.push(key);
	while (keys.length > MAX_PENDING) Storage.removeItem(keys.shift());
	Storage.setItem(INDEX_KEY, keys);
	return {
		url: `https://${host}/siri-llm-resp/${rid}`,
		headers: {
			Host: host,
			"X-Siri-Resp-Id": rid,
			"Content-Length": "0",
			"User-Agent": USER_AGENT,
		},
		body: "",
	};
}

/**
 * Stage 2：按 rid 取回并删除暂存的本地响应。
 * @param {string} rid 请求编号
 * @returns {{status:number,headers:Record<string,string>,body:string}|null} 暂存的响应；找不到时返回 null
 */
export function takeResponse(rid) {
	if (!/^[0-9a-f]+$/.test(rid)) return null;
	const key = `${PREFIX}${rid}`;
	const saved = Storage.getItem(key, null);
	Storage.removeItem(key);
	if (!saved || typeof saved !== "object" || typeof saved.body !== "string") return null;
	return {
		status: typeof saved.status === "number" ? saved.status : 200,
		headers: saved.headers && typeof saved.headers === "object" ? saved.headers : {},
		body: saved.body,
	};
}
