# BRIL STORE

Архитектура: браузер/планшет -> Node.js (API) -> SQLite (data/bril.db) + файлы (data/files).

- server.js: сервер, база, API, хранилище
- public/index.html: магазин
- public/admin.html: админка

## Запуск (нужен Node.js 22.13+, npm install не нужен)
Linux/macOS:  ADMIN_PASSWORD='ваш-длинный-пароль' ADMIN_PATH=my-secret-panel node server.js
Windows PowerShell:  $env:ADMIN_PASSWORD='...'; $env:ADMIN_PATH='my-secret-panel'; node server.js

Магазин: http://IP-компьютера:3000 (телефон в той же Wi-Fi сети)
Админка: http://IP-компьютера:3000/my-secret-panel

## Интернет
Нужен сервер с постоянным диском и обязательно HTTPS (например, VPS + Caddy), иначе пароль передаётся открыто.
Регулярно копируйте папку data (при остановленном сервере).
