export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

// 解析接口响应：非 JSON（如反代 502 页面）统一提示，不暴露原始解析错误。
export function parseApiResponse(status: number, text: string): any {
  let json: any = null;
  if (text) {
    try { json = JSON.parse(text); } catch { throw new Error("服务暂不可用"); }
  }
  if (status < 200 || status >= 300) throw new ApiError(json?.error ?? "请求失败", status);
  return json;
}
