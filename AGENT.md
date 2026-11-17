# AGENT.md — 协作约定与踩坑记录

本文件记录 AI/人类协作者在本仓库必须遵守的工程约定。**新增踩坑记录时，放在「踩坑记录」小节并注明日期与影响范围。**

---

## 踩坑记录

### 2026-11-17 · Windows PowerShell ANSI 解码导致中文/图标被写坏（必须遵守）

#### 现象

- 页面出现乱码：商品详情信任条图标变成生僻汉字序列（`U+9241`、`U+923B`、`U+922B` 一类），中文注释变成 `U+951B`、`U+6D93` 等生僻字。
- 文件「看起来正常」但内容已是合法 UTF-8 的**乱码字符串**，TypeScript 编译、测试全部通过，只有渲染/阅读时暴露。
- 也出现过 JSON 配置文件被写入 BOM，导致 Stryker/CLI 报 `Unexpected token '\uFEFF'`。

#### 根因

Windows PowerShell 5.1 的文本 cmdlet 默认按 **ANSI/GBK** 解码无 BOM 的 UTF-8 文件：

1. `Get-Content path`（不带 `-Encoding`）把 UTF-8 中文按 GBK 解码 → 读进内存时已损坏；
2. 再 `Set-Content` / `Out-File` 写回，就把损坏后的字符以 UTF-8 保存 → **文件被永久写坏**；
3. `Set-Content -Encoding utf8` 在 PS 5.1 还会额外加 BOM（对 JSON/配置类工具不友好）。

另外，文件被其他进程（编辑器/构建 watcher）短暂占用时，编辑工具会报 `ReplaceFileW EIO (Win32 32)`；此时若改用 `Set-Content` 整文件重写，就极易踩中上面的 ANSI 往返损坏。

#### 本仓库已发生的事故

| 时间/阶段 | 文件 | 后果 | 处理 |
| --- | --- | --- | --- |
| M3 购物车修复 | `apps/web/src/features/pdp/PdpPage.tsx` | 信任条 3 个图标字符 + 2 处注释被写坏，页面显示乱码 | 2026-11-17 修复（commit `d6a7fbb`），补图标渲染回归测试 |
| M4 期间 | `OrderDetailPage.tsx` / `order-detail.spec.tsx` | 整文件中文被 ANSI 读坏（编译语法错误） | 从 git 恢复后用安全方式重放修改 |
| M2/M3 多次 | 测试文件、脚本 | 中文断言/注释被写坏，测试仍可能通过 | 逐个从 git 恢复 |
| M6 工程化 | `apps/api/stryker.config.json` | `Set-Content` 写入 BOM，Stryker 拒绝解析 | 改为无 BOM 写入 |

#### 强制规则（写代码/改文件前先读）

1. **含非 ASCII 的文件，禁止用 `Get-Content` / `Set-Content` / `Out-File` / `Add-Content` 做读改写。**
2. 必须整文件读写时，用 .NET API 并显式 UTF-8（无 BOM）：

   ```powershell
   $utf8 = New-Object System.Text.UTF8Encoding($false)
   $path = (Resolve-Path 'apps/web/src/features/pdp/PdpPage.tsx').Path
   $text = [System.IO.File]::ReadAllText($path, $utf8)
   # ... 对 $text 做精确字符串替换 ...
   [System.IO.File]::WriteAllText($path, $text, $utf8)
   ```

3. 优先使用仓库提供的 `edit` / `write` 文件工具（按 UTF-8 处理，且带冲突保护）。
4. 遇到文件被占用（`ReplaceFileW EIO (Win32 32)`）时：
   - 先重试文件编辑工具；
   - 仍失败则用 **临时副本 + .NET FileStream 原地写入**（不要 `Set-Content`）：

   ```powershell
   $utf8 = New-Object System.Text.UTF8Encoding($false)
   $bytes = $utf8.GetBytes($text)
   $fs = [System.IO.File]::Open($path, 'Open', 'Write', 'ReadWrite')
   try { $fs.SetLength(0); $fs.Write($bytes, 0, $bytes.Length) } finally { $fs.Close() }
   ```

5. **JSON/YAML/配置一律无 BOM**（`UTF8Encoding($false)`），避免 CLI 解析失败。
6. **控制台乱码 ≠ 文件损坏**：`Get-Content`/终端按 ANSI 显示 UTF-8 中文时会"看起来乱码"，这是显示问题；判断文件是否损坏要看字节/码点：
   - 用 `[System.IO.File]::ReadAllText($path, $utf8)` 读取并检查是否含异常生僻字/U+FFFD；
   - 或对 dev server 响应做字节级 UTF-8 解码校验。
   - **不要**因为控制台显示乱码就去"修复"文件——先验证。
7. 全文件替换后若 `git diff` 出现**整文件所有中文行都变化**，立即回滚（`git checkout -- <file>`），改用精确替换重放；不要提交这种 diff。
8. 修改含中文的源码后，至少运行一次 `pnpm check:encoding` 并检查 `git diff` 只包含预期行。

#### 自动化守卫

- 脚本：`scripts/check-encoding.mjs`（`pnpm check:encoding`）扫描 `apps/packages/docs/deploy/scripts` 中的 UTF-8→GBK mojibake 与 U+FFFD，命中即退出 1。
- CI：`.github/workflows/ci.yml` 在 lint 前执行 `pnpm check:encoding`。
- 回归测试：`apps/web/test/pdp-page.spec.tsx` 显式断言信任条图标与文案（防止用户可见文案被写坏却无测试发现）。
- 守卫脚本自身用码点（`0x....`）定义乱码字符，避免守卫文件自证有罪。

#### 恢复流程（发现文件被写坏时）

```powershell
git diff -- <file>            # 确认是否整文件中文都变了
git checkout -- <file>        # 回滚到 HEAD
# 然后用「规则 2」的安全读写方式重新应用原本想做的精确修改
```

#### 给协作 Agent 的提示词级约束

- 在 Windows 下改含中文的源码：**只用 edit/write 工具或 .NET UTF-8 读写**；禁止 shell 文本 cmdlet 往返。
- 修改后用 `git diff` 自检：diff 应只包含语义改动，不应出现超大范围中文行变化。
- 发现用户报告「乱码」时：先按上述方式确认是**源文件损坏**还是**控制台/浏览器缓存显示问题**，再动手修。
