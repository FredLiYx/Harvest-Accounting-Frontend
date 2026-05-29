# Harvest Accounting Frontend

Harvest Accounting 前端使用 Vue 3 + TypeScript + Vite 构建。应用支持离线优先的本地记账、游客模式、登录后的后端同步，以及凭证文件的本地保存和后端同步。

## 运行配置

后端地址通过环境变量配置：

```bash
VITE_API_BASE_URL=http://localhost:8080
```

未配置时默认使用 `http://localhost:8080`。

凭证文件由 Vite 本地中间件写入当前系统用户的文档目录：

```text
~/Documents/HarvestAccounting/<用户邮箱或 guest>/
```

注意：`/__local_vouchers` 是前端开发服务器中的本地文件中间件。仅静态部署 `dist` 时，浏览器不能直接写入本地 Documents 目录，需要用包含该中间件能力的 Node 宿主或另行实现本地文件服务。

## 账号与运行模式

- 未登录时使用游客身份，用户 ID 为 `local-user`，邮箱目录标识为 `guest`。
- 游客身份只使用本地 IndexedDB 和本地凭证目录，不进行后端同步。
- 前端启动时会通过 `GET /api/categories` 检查后端是否可连接。
- 后端不可连接且当前没有登录会话时，只能以游客身份进入系统。
- 后端不可连接但本地已有登录会话时，保留登录状态，暂停同步。
- 登录或注册入口只有在检测到后端可连接时才生效。
- 游客切换为登录用户时，如果检测到本地游客数据，界面会询问是否同步到登录账号。

## 本地 IndexedDB

本地数据库定义在 `src/db/indexedDb.ts`。

| 项 | 值 |
| --- | --- |
| 数据库名 | `harvest-accounting` |
| 当前版本 | `4` |

### `users`

主键：`id`

```ts
interface AccountUser {
  id: string
  email?: string
  displayName: string
  createdAt: string
  updatedAt?: string
  voucherDirectoryName?: string
  voucherDirectoryHandle?: unknown
}
```

`voucherDirectoryName` 当前用于记录显示目录；实际凭证写入位置由 Vite 中间件固定为 Documents 下的 `HarvestAccounting` 目录。

### `entries`

主键：`id`

索引：

- `userId`
- `occurredAt`
- `categoryId`

```ts
interface AccountingEntry {
  id: string
  userId: string
  kind: 'income' | 'expense'
  categoryId: string
  amount: number
  currency: string
  occurredAt: string
  note: string
  voucher?: VoucherImage
  createdAt: string
  updatedAt: string
  deletedAt?: string | null
}
```

登录用户删除收支记录时会写入 `deletedAt` 作为同步墓碑；游客记录删除时直接从本地删除。

### `categories`

主键：`id`

索引：

- `kind`

```ts
interface EntryCategory {
  id: string
  userId?: string | null
  name: string
  kind: 'income' | 'expense'
  isDefault: boolean
  createdAt: string
  updatedAt?: string
  deletedAt?: string | null
}
```

默认分类不可编辑、不可删除。自定义分类只能由所属用户编辑或软删除。

### `currencies`

主键：`code`

```ts
interface CurrencyOption {
  code: string
  userId?: string | null
  name: string
  symbol: string
  isDefault: boolean
  createdAt: string
  updatedAt?: string
  deletedAt?: string | null
}
```

默认币种不可编辑、不可删除。自定义币种只能由所属用户编辑或软删除。`code` 是同步和引用标识，编辑接口不允许修改；需要更换 `code` 时应新增币种并删除旧币种。

### `vouchers`

主键：`id`

索引：

- `entryId`
- `userEmail`

```ts
interface LocalVoucherFile {
  id: string
  entryId: string
  userEmail: string
  fileName: string
  storedName?: string
  mimeType: string
  sizeBytes: number
  fileHandle?: unknown
  localPath?: string
  directoryPath?: string
  updatedAt: string
}
```

本地凭证元数据保存在 IndexedDB 中，实际文件保存在 `Documents/HarvestAccounting/<用户邮箱或 guest>/`。

## 业务数据格式

### `VoucherImage`

收支记录中保存的凭证引用：

```ts
interface VoucherImage {
  id: string
  name: string
  type: string
  dataUrl?: string | null
  url?: string
  localUrl?: string
}
```

当前保存记录时不再把文件内容长期存入 `dataUrl`。`voucher.id` 用于关联本地 `vouchers` 表和后端凭证记录。

### `VoucherFile`

后端同步返回的凭证元数据：

```ts
interface VoucherFile {
  id: string
  userId?: string
  entryId?: string
  fileName: string
  mimeType: string
  sizeBytes: number
  downloadUrl?: string
  createdAt: string
  updatedAt: string
  deletedAt?: string | null
}
```

同步拉取到带 `downloadUrl` 的新凭证时，前端会下载文件并复制到本地 Documents 凭证目录。

## 后端 API

通用请求规则：

- API 基础地址：`VITE_API_BASE_URL`
- 需要登录的接口使用请求头 `Authorization: Bearer <token>`
- JSON 请求默认使用 `Content-Type: application/json`
- 文件上传使用 `FormData`，不手动设置 JSON Content-Type

### 后端连接检查

```http
GET /api/categories
```

前端只用这个接口判断后端是否可连接。只要网络请求有响应即视为可连接；网络错误视为不可连接。

### 账号接口

#### `POST /api/auth/register`

请求：

```json
{
  "email": "user@example.com",
  "password": "password",
  "displayName": "User"
}
```

响应：

```json
{
  "user": {
    "id": "user_001",
    "email": "user@example.com",
    "displayName": "User",
    "createdAt": "2026-05-29T00:00:00.000Z",
    "updatedAt": "2026-05-29T00:00:00.000Z"
  },
  "token": "jwt-or-session-token",
  "lastSyncedAt": "2026-05-29T00:00:00.000Z"
}
```

#### `POST /api/auth/sign-in`

请求：

```json
{
  "email": "user@example.com",
  "password": "password"
}
```

响应同注册接口。

#### `POST /api/auth/sign-out`

请求头：

```http
Authorization: Bearer <token>
```

响应：

```json
{
  "ok": true
}
```

#### `POST /api/auth/password-reset/request`

请求：

```json
{
  "email": "user@example.com"
}
```

响应：

```json
{
  "ok": true,
  "email": "user@example.com",
  "emailServiceConfigured": true,
  "message": "..."
}
```

#### `POST /api/auth/password-reset/one-click`

请求：

```json
{
  "email": "user@example.com",
  "newPassword": "new-password"
}
```

响应：

```json
{
  "ok": true
}
```

### 同步接口

前端当前不直接调用单条收支记录的 CRUD 接口，核心业务数据通过同步接口推送和拉取。

#### `POST /api/sync/push`

请求头：

```http
Authorization: Bearer <token>
```

请求：

```ts
interface SyncPayload {
  entries: AccountingEntry[]
  categories: EntryCategory[]
  currencies: CurrencyOption[]
  clientSyncedAt?: string
}
```

示例：

```json
{
  "entries": [],
  "categories": [],
  "currencies": [],
  "clientSyncedAt": "2026-05-29T00:00:00.000Z"
}
```

响应：

```json
{
  "ok": true,
  "syncedAt": "2026-05-29T00:01:00.000Z"
}
```

#### `GET /api/sync/pull?since=<ISO8601>`

请求头：

```http
Authorization: Bearer <token>
```

响应：

```ts
interface SyncResult {
  entries: AccountingEntry[]
  categories: EntryCategory[]
  currencies: CurrencyOption[]
  vouchers?: VoucherFile[]
  syncedAt: string
}
```

`deletedAt` 不为空的数据表示墓碑数据。前端会据此更新或删除本地 IndexedDB 记录。

### 自定义分类接口

新增分类当前先写入本地 IndexedDB，再通过 `/api/sync/push` 同步。编辑和删除已接入独立接口。

#### `PUT /api/categories/{id}`

请求头：

```http
Authorization: Bearer <token>
```

请求：

```json
{
  "name": "交通",
  "kind": "expense"
}
```

响应：

```json
{
  "category": {
    "id": "expense-custom-001",
    "userId": "user_001",
    "name": "交通",
    "kind": "expense",
    "isDefault": false,
    "createdAt": "2026-05-29T00:00:00.000Z",
    "updatedAt": "2026-05-29T00:10:00.000Z",
    "deletedAt": null
  }
}
```

#### `DELETE /api/categories/{id}`

请求头：

```http
Authorization: Bearer <token>
```

响应：

```json
{
  "ok": true
}
```

后端应执行软删除，并在后续增量同步中返回带 `deletedAt` 的墓碑数据。

### 自定义币种接口

新增币种当前先写入本地 IndexedDB，再通过 `/api/sync/push` 同步。编辑和删除已接入独立接口。

#### `PUT /api/currencies/{code}`

请求头：

```http
Authorization: Bearer <token>
```

请求：

```json
{
  "name": "新加坡元",
  "symbol": "S$"
}
```

响应：

```json
{
  "currency": {
    "code": "SGD",
    "userId": "user_001",
    "name": "新加坡元",
    "symbol": "S$",
    "isDefault": false,
    "createdAt": "2026-05-29T00:00:00.000Z",
    "updatedAt": "2026-05-29T00:10:00.000Z",
    "deletedAt": null
  }
}
```

`code` 不允许通过编辑接口修改。

#### `DELETE /api/currencies/{code}`

请求头：

```http
Authorization: Bearer <token>
```

响应：

```json
{
  "ok": true
}
```

后端应执行软删除，并在后续增量同步中返回带 `deletedAt` 的墓碑数据。

### 后端凭证接口

#### `POST /api/vouchers`

请求头：

```http
Authorization: Bearer <token>
```

请求类型：`multipart/form-data`

字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `file` | `File` | 用户上传的凭证文件 |
| `entryId` | `string` | 收支记录 ID |

响应：

```json
{
  "voucher": {
    "id": "voucher_001",
    "userId": "user_001",
    "entryId": "entry_001",
    "fileName": "receipt.jpg",
    "mimeType": "image/jpeg",
    "sizeBytes": 12345,
    "downloadUrl": "/api/vouchers/voucher_001/download",
    "createdAt": "2026-05-29T00:00:00.000Z",
    "updatedAt": "2026-05-29T00:00:00.000Z",
    "deletedAt": null
  }
}
```

#### `DELETE /api/vouchers/{id}`

请求头：

```http
Authorization: Bearer <token>
```

响应：

```json
{
  "ok": true
}
```

#### 凭证下载

前端使用 `VoucherFile.downloadUrl` 发起下载：

```http
GET <downloadUrl>
Authorization: Bearer <token>
```

响应体为文件二进制内容。前端会把下载结果写入本地 Documents 凭证目录。

## 前端本地凭证中间件

本地凭证接口由 `vite.config.ts` 中的 `local-voucher-storage` 插件提供。

### `POST /__local_vouchers`

请求体：原始文件二进制。

请求头：

| 请求头 | 说明 |
| --- | --- |
| `Content-Type` | 文件 MIME 类型 |
| `X-Entry-Id` | 收支记录 ID |
| `X-File-Name` | `encodeURIComponent` 后的原始文件名 |
| `X-File-Type` | 文件 MIME 类型 |
| `X-User-Email` | 用户邮箱；游客为 `guest` |
| `X-Voucher-Id` | 凭证 ID |

响应：

```json
{
  "voucher": {
    "id": "voucher_001",
    "entryId": "entry_001",
    "userEmail": "user@example.com",
    "fileName": "receipt.jpg",
    "storedName": "voucher_001.jpg",
    "mimeType": "image/jpeg",
    "sizeBytes": 12345,
    "localPath": "C:\\Users\\name\\Documents\\HarvestAccounting\\user@example.com\\voucher_001.jpg",
    "directoryPath": "C:\\Users\\name\\Documents\\HarvestAccounting\\user@example.com",
    "updatedAt": "2026-05-29T00:00:00.000Z"
  }
}
```

### `GET /__local_vouchers?path=<localPath>&type=<mimeType>`

读取本地凭证文件并返回 Blob。插件会校验 `path` 必须位于 `~/Documents/HarvestAccounting` 下。

### `DELETE /__local_vouchers?path=<localPath>`

删除本地凭证文件。删除收支记录或删除凭证时会调用该接口，物理文件清理失败不会阻断本地记录删除。

## 主要业务流程

### 初始化

1. 执行 `seedDefaults()`，写入默认分类、默认币种和本地用户。
2. 通过 `GET /api/categories` 检查后端连接。
3. 如果存在本地登录会话，恢复登录状态。
4. 后端可连接时执行同步；不可连接时保留登录状态但暂停同步。
5. 从 IndexedDB 刷新当前用户可见数据。

### 保存收支记录和凭证

1. 先保存收支记录到 IndexedDB。
2. 如果用户选择了凭证文件，调用 `/__local_vouchers` 把文件复制到 Documents 凭证目录。
3. 保存本地凭证元数据到 IndexedDB 的 `vouchers` 表。
4. 登录状态下尝试执行后端同步和 `POST /api/vouchers` 上传。
5. 后端同步或凭证上传失败不会回滚本地保存，界面会保留本地记录并提示稍后同步。
6. 保存流程结束后刷新收支明细。

### 查看凭证

- 图片文件：读取本地 Blob 后用弹窗预览。
- PDF 文件：读取本地 Blob 后在新标签页打开。
- 其它类型：提示不能直接预览，并显示本地凭证目录位置。

### 删除凭证或收支记录

- 删除凭证时会清理本地物理文件、本地 `vouchers` 元数据，并更新收支记录的 `voucher` 字段。
- 删除带凭证的收支记录时，会一并删除本地凭证文件。
- 登录用户删除记录时写入 `deletedAt` 墓碑并参与同步。
- 游客删除记录时直接本地硬删除。

### 同步

同步入口在 `src/stores/accountingStore.ts` 的 `syncNow()`：

1. 未登录直接跳过。
2. 后端未连接时重新检测；仍不可连接则暂停同步。
3. 推送当前用户的收支记录、自定义分类、自定义币种到 `/api/sync/push`。
4. 从 `/api/sync/pull` 拉取服务端增量。
5. 合并收支记录、分类、币种和凭证元数据。
6. 对拉取到的新凭证，根据 `downloadUrl` 下载并写入本地 Documents 凭证目录。

## 默认基础数据

默认收入分类：

- 工资
- 奖金
- 贷款

默认支出分类：

- 餐饮
- 娱乐
- 房租
- 还款
- 医疗

默认币种：

- `CNY` 人民币 `¥`
- `USD` 美元 `$`
- `EUR` 欧元 `€`
- `JPY` 日元 `¥`
- `GBP` 英镑 `£`
- `HKD` 港币 `HK$`

启动时会清理旧版本遗留的默认分类 `income-borrow`，避免收入类型下拉中出现重复的“借款”。

## 后端实现约束

- 时间字段统一使用 ISO 8601 字符串。
- 金额字段前端为 `number`，后端落库建议使用 decimal 类型。
- 默认分类和默认币种不可编辑、不可删除。
- 自定义分类和自定义币种只能由所属用户操作。
- 分类、币种、登录用户记录删除应使用软删除，并通过增量同步返回墓碑数据。
- 币种 `code` 不可通过编辑接口修改。
- 凭证文件元数据通过同步返回，文件内容通过 `downloadUrl` 单独下载。
