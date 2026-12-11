# 域名与证书（yinling.yuanxusoftware.top）

线上当前配置，留档以便换机或重建时复现。**不要**在没确认服务器现状前直接覆盖别处的 nginx 配置。

## 前置

- 域名 A 记录指向 118.31.106.211
- 服务器已装 nginx 与 certbot（webroot 为 /var/www/certbot）
- 主域已备案（子域继承）

## 步骤

```bash
# 1. 先放 80 端口配置（只做证书验证与跳转）
#    配置文件前半段即可，切勿在证书签发前写 443 段，否则 nginx 重启会因证书缺失失败
cp yinling.yuanxusoftware.top.conf /etc/nginx/conf.d/
# 临时注释掉 443 段后 nginx -t && nginx -s reload

# 2. 签证书（复用已有账号，无需再次填写邮箱）
certbot certonly --webroot -w /var/www/certbot -d yinling.yuanxusoftware.top \
  --non-interactive --agree-tos

# 3. 恢复完整配置并重载
nginx -t && nginx -s reload
```

## 配置要点

- 80 只做 ACME 验证与 301 跳 HTTPS，不对外提供内容
- `/api/agent/chat` 单独关掉 `proxy_buffering`，否则流式回答会被憋成一次性输出
- `client_max_body_size 20m`：拍药盒、传照片要够用
- 证书到期 2027-03-11，certbot 定时任务自动续期，续期后会 reload

## 验证过的链路

- HTTP 301 → HTTPS，证书域名匹配
- 首页与静态资源 200
- 演示登录返回会话 Cookie
- 流式对话首块 137ms 到达（mock 模型；真模型会更慢但同样是逐块）
