import { Console, done } from "./deps.mjs";
import { headerOf } from "./headers.mjs";
import { takeResponse } from "./shadowrocket-bridge.mjs";

const URL_RID = /\/siri-llm-resp\/([0-9a-f]+)(?:[?#]|$)/;

/**
 * Shadowrocket http-response 脚本入口：取回 Stage 1（http-request）暂存的本地响应，
 * 在响应阶段替换 status / headers / body 返回给客户端（绕过 Shadowrocket 2.2.93 POST http-request 回显请求体的问题）。
 * 没有 rid 的正常放行请求（例如关闭接管时原样发给千问的对话）直接原样放行。
 * @returns {void}
 */
export function run() {
	Console.logLevel = "OFF";
	try {
		const urlRid = URL_RID.exec(String(globalThis.$request?.url ?? ""))?.[1] ?? "";
		const headerRid = headerOf(globalThis.$request?.headers, "x-siri-resp-id");
		const rid = urlRid || (headerRid && /^[0-9a-f]+$/.test(headerRid) ? headerRid : "");
		const saved = rid ? takeResponse(rid) : null;
		if (!saved) return done({});
		done({ status: saved.status, headers: saved.headers, body: saved.body });
	} catch {
		done({});
	}
}
