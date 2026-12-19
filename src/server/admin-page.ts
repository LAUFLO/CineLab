const ADMIN_PAGE = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>CineLab Server · Admin</title>
<style>
  :root { color-scheme: dark light; --bg: #0a0a0a; --surface: #161618; --border: rgba(255,255,255,.08); --text: #e8e8ea; --muted: #8b8b90; --code-bg: #1c1c1e; }
  @media (prefers-color-scheme: light) { :root { --bg: #f7f7f8; --surface: #ffffff; --border: rgba(0,0,0,.08); --text: #18181b; --muted: #71717a; --code-bg: #f4f4f5; } }
  * { box-sizing: border-box; }
  html, body { width: 100%; height: 100%; margin: 0; }
  body { display: grid; place-items: center; padding: 24px; background: var(--bg); color: var(--text); font: 13px/1.65 Inter, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
  main { width: min(440px, 100%); border: 1px solid var(--border); border-radius: 16px; background: var(--surface); padding: 26px 24px; text-align: center; box-shadow: 0 12px 32px rgba(0,0,0,.32); }
  h1 { margin: 0 0 8px; font-size: 17px; font-weight: 650; letter-spacing: -0.01em; }
  p { margin: 0 0 8px; color: var(--muted); font-size: 12px; }
  code { display: inline-block; margin-top: 10px; padding: 7px 10px; border-radius: 8px; background: var(--code-bg); color: var(--text); font-family: ui-monospace, Consolas, monospace; font-size: 11px; }
</style>
</head>
<body>
<main>
  <h1>管理端界面尚未构建 / Admin UI is not built</h1>
  <p>服务端 API 已启动，但未找到管理端静态资源。请先在项目根目录执行：</p>
  <code>corepack pnpm build:admin</code>
  <p>构建完成后重新部署或刷新页面 / Build the admin UI and reload.</p>
</main>
</body>
</html>`

export function adminPage(): string {
  return ADMIN_PAGE
}
