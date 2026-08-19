require('dotenv').config();

const express = require('express');
const session = require('express-session');
const { google } = require('googleapis');

const app = express();

const PORT = Number(process.env.PORT || 3000);

const SESSION_SECRET =
    process.env.SESSION_SECRET || 'GETWIN-YOUTUBE-CONTROLLER-SECRET';

const GOOGLE_CLIENT_ID =
    process.env.GOOGLE_CLIENT_ID;

const GOOGLE_CLIENT_SECRET =
    process.env.GOOGLE_CLIENT_SECRET;

const GOOGLE_REDIRECT_URI =
const REDIRECT_URI =
    'https://jacket-falls-survival-bind.trycloudflare.com/oauth2callback';


// ============================================================
// Google OAuth
// ============================================================

const oauth2Client = new google.auth.OAuth2(
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI
);


// ============================================================
// Express
// ============================================================

app.use(express.json());

app.use(
    express.urlencoded({
        extended: true
    })
);


// ============================================================
// Session
// ============================================================

app.use(
    session({
        secret: SESSION_SECRET,

        resave: false,

        saveUninitialized: false,

        cookie: {
            httpOnly: true,

            secure: false,

            sameSite: 'lax',

            maxAge: 7 * 24 * 60 * 60 * 1000
        }
    })
);


// ============================================================
// HTML Escape
// ============================================================

function escapeHtml(value) {

    if (
        value === null ||
        value === undefined
    ) {
        return '';
    }

    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}


// ============================================================
// YouTube Client
// ============================================================

function getYouTubeClient(req) {

    if (
        !req.session ||
        !req.session.tokens
    ) {
        return null;
    }

    oauth2Client.setCredentials(
        req.session.tokens
    );

    return google.youtube({
        version: 'v3',
        auth: oauth2Client
    });
}


// ============================================================
// API Error
// ============================================================

function getApiErrorMessage(error) {

    console.error(error);

    if (
        error &&
        error.response &&
        error.response.data &&
        error.response.data.error
    ) {

        const apiError =
            error.response.data.error;

        if (
            Array.isArray(apiError.errors) &&
            apiError.errors.length > 0
        ) {

            const detail =
                apiError.errors[0];

            const reason =
                detail.reason || '';

            if (
                reason === 'errorStreamInactive'
            ) {
                return 'Stream 尚未 ACTIVE，YouTube 尚未收到有效串流訊號。';
            }

            if (
                reason === 'invalidTransition'
            ) {
                return '目前的直播狀態無法執行這個操作。';
            }

            if (
                reason === 'redundantTransition'
            ) {
                return 'YouTube 正在處理相同的狀態轉換，請稍候。';
            }

            if (
                reason === 'liveStreamingNotEnabled'
            ) {
                return '這個 YouTube 頻道目前沒有啟用直播功能。';
            }

            if (
                reason === 'insufficientLivePermissions'
            ) {
                return '目前 Google 帳號沒有足夠的 YouTube 直播權限。';
            }

            if (
                reason === 'concurrentBroadcastsExceedLimit'
            ) {
                return '已達 YouTube 同時直播數量限制。';
            }

            if (
                reason === 'rateLimitExceeded'
            ) {
                return 'YouTube API 請求過於頻繁，請稍候再試。';
            }

            if (
                detail.message
            ) {
                return detail.message;
            }
        }

        if (
            apiError.message
        ) {
            return apiError.message;
        }
    }

    if (
        error &&
        error.message
    ) {
        return error.message;
    }

    return 'YouTube API 發生未知錯誤。';
}


// ============================================================
// Broadcast 狀態文字
// ============================================================

function broadcastStatusText(status) {

    const map = {
        created: '🟡 已建立',
        ready: '🟡 準備就緒',
        testing: '🟡 測試中',
        testStarting: '🟡 測試啟動中',
        liveStarting: '🟠 直播啟動中',
        live: '🔴 直播中',
        complete: '⚪ 已結束',
        revoked: '⚫ 已撤銷'
    };

    return map[status] || '⚪ ' + (status || '未知');
}


// ============================================================
// Stream 狀態文字
// ============================================================

function streamStatusText(status) {

    const map = {
        active: '🟢 串流正常',
        ready: '🟡 串流準備就緒',
        inactive: '🟠 串流未啟用',
        created: '⚪ 串流已建立',
        error: '🔴 串流錯誤'
    };

    return map[status] || '⚪ ' + (status || '未知');
}


// ============================================================
// Health 狀態文字
// ============================================================

function healthStatusText(status) {

    const map = {
        good: '🟢 訊號良好',
        noData: '⚪ 尚無訊號',
        bad: '🔴 訊號異常'
    };

    return map[status] || '⚪ ' + (status || '未知');
}


// ============================================================
// 取得 Stream
// ============================================================

async function getStreamById(youtube, streamId) {

    if (!streamId) {
        return null;
    }

    const response =
        await youtube.liveStreams.list({
            part: [
                'id',
                'snippet',
                'status'
            ],
            id: streamId
        });

    const items =
        response.data.items || [];

    if (
        items.length === 0
    ) {
        return null;
    }

    const stream =
        items[0];

    return {
        id: stream.id,

        title:
            stream.snippet &&
            stream.snippet.title
                ? stream.snippet.title
                : '',

        status:
            stream.status &&
            stream.status.streamStatus
                ? stream.status.streamStatus
                : null,

        health:
            stream.status &&
            stream.status.healthStatus &&
            stream.status.healthStatus.status
                ? stream.status.healthStatus.status
                : null
    };
}


// ============================================================
// 取得 Broadcast
// ============================================================

async function getBroadcasts(youtube) {

    console.log('📡 取得 YouTube Broadcast 清單...');

    const response =
        await youtube.liveBroadcasts.list({

            part: [
                'id',
                'snippet',
                'contentDetails',
                'status'
            ],

            mine: true,

            broadcastType: 'event',

            maxResults: 50
        });

    const items =
        response.data.items || [];

    console.log(
        '📺 YouTube Broadcast 數量:',
        items.length
    );

    const allowedStatuses = [
        'created',
        'ready',
        'testing',
        'testStarting',
        'liveStarting',
        'live'
    ];

    const activeBroadcasts =
        items.filter(function (item) {

            const status =
                item.status &&
                item.status.lifeCycleStatus;

            return allowedStatuses.includes(
                status
            );
        });

    const result = [];

    for (
        const broadcast of activeBroadcasts
    ) {

        let stream = null;

        const streamId =
            broadcast.contentDetails &&
            broadcast.contentDetails.boundStreamId
                ? broadcast.contentDetails.boundStreamId
                : null;

        if (streamId) {

            try {

                stream =
                    await getStreamById(
                        youtube,
                        streamId
                    );

            } catch (error) {

                console.error(
                    '取得 Stream 失敗:',
                    error.message
                );

            }
        }

        result.push({

            id:
                broadcast.id,

            title:
                broadcast.snippet &&
                broadcast.snippet.title
                    ? broadcast.snippet.title
                    : '未命名直播',

            scheduledStartTime:
                broadcast.snippet &&
                broadcast.snippet.scheduledStartTime
                    ? broadcast.snippet.scheduledStartTime
                    : null,

            status:
                broadcast.status &&
                broadcast.status.lifeCycleStatus
                    ? broadcast.status.lifeCycleStatus
                    : null,

            privacyStatus:
                broadcast.status &&
                broadcast.status.privacyStatus
                    ? broadcast.status.privacyStatus
                    : null,

            stream:
                stream
        });
    }

    return result;
}


// ============================================================
// 取得單一 Broadcast
// ============================================================

async function getBroadcastById(
    youtube,
    broadcastId
) {

    const response =
        await youtube.liveBroadcasts.list({

            part: [
                'id',
                'snippet',
                'contentDetails',
                'status'
            ],

            id: broadcastId
        });

    const items =
        response.data.items || [];

    if (
        items.length === 0
    ) {
        return null;
    }

    const broadcast =
        items[0];

    let stream = null;

    const streamId =
        broadcast.contentDetails &&
        broadcast.contentDetails.boundStreamId
            ? broadcast.contentDetails.boundStreamId
            : null;

    if (streamId) {

        try {

            stream =
                await getStreamById(
                    youtube,
                    streamId
                );

        } catch (error) {

            console.error(
                '取得 Stream 失敗:',
                error.message
            );

        }
    }

    return {

        id:
            broadcast.id,

        title:
            broadcast.snippet &&
            broadcast.snippet.title
                ? broadcast.snippet.title
                : '',

        status:
            broadcast.status &&
            broadcast.status.lifeCycleStatus
                ? broadcast.status.lifeCycleStatus
                : null,

        privacyStatus:
            broadcast.status &&
            broadcast.status.privacyStatus
                ? broadcast.status.privacyStatus
                : null,

        stream:
            stream
    };
}


// ============================================================
// API：取得 Channel + Broadcast
// ============================================================

app.get(
    '/api/status',
    async function (req, res) {

        console.log('');
        console.log('========================================');
        console.log('📡 /api/status');
        console.log('========================================');

        try {

            if (
                !req.session ||
                !req.session.tokens
            ) {

                console.log(
                    '❌ Session 不存在'
                );

                return res
                    .status(401)
                    .json({
                        success: false,
                        message: '尚未登入 Google。'
                    });
            }

            console.log(
                '✅ Google Session 存在'
            );

            const youtube =
                getYouTubeClient(req);

            if (!youtube) {

                return res
                    .status(401)
                    .json({
                        success: false,
                        message: '無法建立 YouTube Client。'
                    });
            }

            console.log(
                '📡 取得 YouTube Channel...'
            );

            const channelResponse =
                await youtube.channels.list({

                    part: [
                        'snippet'
                    ],

                    mine: true
                });

            const channels =
                channelResponse.data.items || [];

            const channel =
                channels.length > 0
                    ? channels[0]
                    : null;

            console.log(
                '✅ Channel API 完成'
            );

            const broadcasts =
                await getBroadcasts(
                    youtube
                );

            console.log(
                '✅ Broadcast API 完成'
            );

            return res.json({

                success: true,

                channel: channel
                    ? {
                        id:
                            channel.id,

                        title:
                            channel.snippet &&
                            channel.snippet.title
                                ? channel.snippet.title
                                : '未知頻道'
                    }
                    : null,

                broadcasts:
                    broadcasts
            });

        } catch (error) {

            console.error(
                '❌ /api/status 錯誤'
            );

            console.error(error);

            return res
                .status(500)
                .json({

                    success: false,

                    message:
                        getApiErrorMessage(
                            error
                        )
                });
        }
    }
);


// ============================================================
// API：開始直播
// ============================================================

app.post(
    '/api/start-live/:broadcastId',
    async function (req, res) {

        const broadcastId =
            req.params.broadcastId;

        console.log('');
        console.log(
            '▶ 開始直播:',
            broadcastId
        );

        try {

            if (
                !req.session ||
                !req.session.tokens
            ) {

                return res
                    .status(401)
                    .json({
                        success: false,
                        message: '尚未登入 Google。'
                    });
            }

            const youtube =
                getYouTubeClient(req);

            const broadcast =
                await getBroadcastById(
                    youtube,
                    broadcastId
                );

            if (!broadcast) {

                return res
                    .status(404)
                    .json({
                        success: false,
                        message: '找不到指定的 Broadcast。'
                    });
            }

            console.log(
                'Title:',
                broadcast.title
            );

            console.log(
                'Status:',
                broadcast.status
            );

            console.log(
                'Stream:',
                broadcast.stream
                    ? broadcast.stream.status
                    : 'none'
            );

            // 已經 LIVE
            if (
                broadcast.status === 'live'
            ) {

                return res.json({
                    success: true,
                    message: '這場直播目前已經是 LIVE。',
                    status: 'live'
                });
            }

            // 正在啟動
            if (
                broadcast.status === 'liveStarting'
            ) {

                return res.json({
                    success: true,
                    message: '這場直播正在啟動中。',
                    status: 'liveStarting'
                });
            }

            // 可以直接轉 LIVE 的狀態
            const allowedStatuses = [
                'ready',
                'testing'
            ];

            if (
                !allowedStatuses.includes(
                    broadcast.status
                )
            ) {

                return res
                    .status(400)
                    .json({

                        success: false,

                        message:
                            '目前狀態為「' +
                            broadcast.status +
                            '」，無法開始直播。'
                    });
            }

            // Stream 不存在
            if (
                !broadcast.stream
            ) {

                return res
                    .status(400)
                    .json({

                        success: false,

                        message:
                            '這場 Broadcast 沒有綁定 Stream。'
                    });
            }

            // Stream 必須 ACTIVE
            if (
                broadcast.stream.status !==
                'active'
            ) {

                return res
                    .status(400)
                    .json({

                        success: false,

                        message:
                            'Stream 目前為「' +
                            (
                                broadcast.stream.status ||
                                '未知'
                            ) +
                            '」，必須先 ACTIVE。'
                    });
            }

            console.log(
                '📡 送出 LIVE transition...'
            );

            const response =
                await youtube.liveBroadcasts.transition({

                    part: [
                        'id',
                        'snippet',
                        'contentDetails',
                        'status'
                    ],

                    broadcastStatus:
                        'live',

                    id:
                        broadcastId
                });

            const newStatus =
                response.data.status &&
                response.data.status.lifeCycleStatus
                    ? response.data.status.lifeCycleStatus
                    : null;

            console.log(
                '✅ 開播成功:',
                newStatus
            );

            return res.json({

                success: true,

                message:
                    '開播指令已成功送出。',

                broadcastId:
                    broadcastId,

                status:
                    newStatus
            });

        } catch (error) {

            console.error(
                '❌ 開始直播失敗'
            );

            console.error(error);

            return res
                .status(500)
                .json({

                    success: false,

                    message:
                        getApiErrorMessage(
                            error
                        )
                });
        }
    }
);


// ============================================================
// API：結束直播
// ============================================================

app.post(
    '/api/end-live/:broadcastId',
    async function (req, res) {

        const broadcastId =
            req.params.broadcastId;

        console.log('');
        console.log(
            '■ 結束直播:',
            broadcastId
        );

        try {

            if (
                !req.session ||
                !req.session.tokens
            ) {

                return res
                    .status(401)
                    .json({
                        success: false,
                        message: '尚未登入 Google。'
                    });
            }

            const youtube =
                getYouTubeClient(req);

            const broadcast =
                await getBroadcastById(
                    youtube,
                    broadcastId
                );

            if (!broadcast) {

                return res
                    .status(404)
                    .json({
                        success: false,
                        message: '找不到指定的 Broadcast。'
                    });
            }

            console.log(
                'Title:',
                broadcast.title
            );

            console.log(
                'Status:',
                broadcast.status
            );

            // 已經結束
            if (
                broadcast.status === 'complete'
            ) {

                return res.json({

                    success: true,

                    message:
                        '這場直播已經結束。',

                    status:
                        'complete'
                });
            }

            // 正在啟動
            if (
                broadcast.status ===
                'liveStarting'
            ) {

                return res
                    .status(400)
                    .json({

                        success: false,

                        message:
                            '直播正在啟動中，請進入 LIVE 後再結束。'
                    });
            }

            // 必須 LIVE
            if (
                broadcast.status !== 'live'
            ) {

                return res
                    .status(400)
                    .json({

                        success: false,

                        message:
                            '目前狀態為「' +
                            broadcast.status +
                            '」，不是 LIVE。'
                    });
            }

            console.log(
                '📡 送出 COMPLETE transition...'
            );

            const response =
                await youtube.liveBroadcasts.transition({

                    part: [
                        'id',
                        'snippet',
                        'contentDetails',
                        'status'
                    ],

                    broadcastStatus:
                        'complete',

                    id:
                        broadcastId
                });

            const newStatus =
                response.data.status &&
                response.data.status.lifeCycleStatus
                    ? response.data.status.lifeCycleStatus
                    : null;

            console.log(
                '✅ 關播成功:',
                newStatus
            );

            return res.json({

                success: true,

                message:
                    '結束直播指令已成功送出。',

                broadcastId:
                    broadcastId,

                status:
                    newStatus
            });

        } catch (error) {

            console.error(
                '❌ 結束直播失敗'
            );

            console.error(error);

            return res
                .status(500)
                .json({

                    success: false,

                    message:
                        getApiErrorMessage(
                            error
                        )
                });
        }
    }
);


// ============================================================
// Google Login
// ============================================================

app.get(
    '/auth/google',
    function (req, res) {

        const scopes = [
            'https://www.googleapis.com/auth/youtube'
        ];

        const authUrl =
            oauth2Client.generateAuthUrl({

                access_type:
                    'offline',

                prompt:
                    'consent',

                scope:
                    scopes
            });

        res.redirect(
            authUrl
        );
    }
);


// ============================================================
// OAuth Callback
// ============================================================

app.get(
    '/oauth2callback',
    async function (req, res) {

        try {

            const code =
                req.query.code;

            if (!code) {

                return res
                    .status(400)
                    .send(
                        '沒有收到 Google 授權碼。'
                    );
            }

            console.log(
                '📡 Google OAuth Callback'
            );

            const result =
                await oauth2Client.getToken(
                    code
                );

            req.session.tokens =
                result.tokens;

            console.log(
                '✅ Google OAuth 登入成功'
            );

            req.session.save(
                function (error) {

                    if (error) {

                        console.error(
                            'Session 儲存失敗:',
                            error
                        );

                        return res
                            .status(500)
                            .send(
                                'Session 儲存失敗。'
                            );
                    }

                    res.redirect('/');
                }
            );

        } catch (error) {

            console.error(
                '❌ OAuth 錯誤'
            );

            console.error(error);

            res
                .status(500)
                .send(
                    '<h1>Google OAuth 錯誤</h1>' +
                    '<pre>' +
                    escapeHtml(
                        getApiErrorMessage(error)
                    ) +
                    '</pre>'
                );
        }
    }
);


// ============================================================
// Logout
// ============================================================

app.get(
    '/logout',
    function (req, res) {

        req.session.destroy(
            function () {

                res.redirect('/');
            }
        );
    }
);


// ============================================================
// Login Page
// ============================================================

function getLoginPage() {

    return `
<!DOCTYPE html>

<html lang="zh-Hant">

<head>

<meta charset="UTF-8">

<meta
    name="viewport"
    content="width=device-width, initial-scale=1.0"
>

<title>GETWIN YouTube Controller</title>

<style>

body {
    margin: 0;
    background: #f4f6f8;
    font-family: Arial, sans-serif;
}

.container {
    width: 90%;
    max-width: 500px;
    margin: 80px auto;
}

.card {
    background: white;
    padding: 35px;
    border-radius: 20px;
    box-shadow: 0 8px 30px rgba(0,0,0,.08);
}

h1 {
    margin-top: 0;
}

.login-button {
    display: block;
    margin-top: 30px;
    padding: 16px;
    background: #2563eb;
    color: white;
    text-align: center;
    text-decoration: none;
    border-radius: 12px;
    font-size: 18px;
    font-weight: bold;
}

</style>

</head>

<body>

<div class="container">

<div class="card">

<h1>
GETWIN YouTube Controller
</h1>

<p>
YouTube Live 遠端控制器
</p>

<a
    class="login-button"
    href="/auth/google"
>
使用 Google 登入
</a>

</div>

</div>

</body>

</html>
`;
}


// ============================================================
// Controller Page
// ============================================================

function getControllerPage() {

    return `
<!DOCTYPE html>

<html lang="zh-Hant">

<head>

<meta charset="UTF-8">

<meta
    name="viewport"
    content="width=device-width, initial-scale=1.0"
>

<title>GETWIN YouTube Controller</title>

<style>

* {
    box-sizing: border-box;
}

body {

    margin: 0;

    background: #f4f6f8;

    color: #222;

    font-family:
        Arial,
        "Microsoft JhengHei",
        sans-serif;
}

.container {

    width: 94%;

    max-width: 900px;

    margin: auto;

    padding:
        15px 0 40px;
}

.header {

    background: #111;

    color: white;

    padding: 24px;

    border-radius: 18px;

    margin-bottom: 18px;
}

.header h1 {

    margin:
        0 0 8px;

    font-size: 26px;
}

.header p {

    margin: 0;

    color: #bbb;
}

.card {

    background: white;

    padding: 22px;

    border-radius: 18px;

    margin-bottom: 18px;

    box-shadow:
        0 5px 20px
        rgba(0,0,0,.06);
}

.channel {

    background: #f5f5f5;

    padding: 18px;

    border-radius: 12px;

    font-size: 22px;

    font-weight: bold;
}

.loading {

    text-align: center;

    padding: 30px;

    color: #777;
}

.error {

    background: #fee2e2;

    color: #991b1b;

    padding: 16px;

    border-radius: 12px;

    line-height: 1.6;
}

.broadcast {

    background: #fafafa;

    border: 1px solid #e5e5e5;

    border-radius: 15px;

    padding: 20px;

    margin-top: 15px;
}

.title {

    font-size: 20px;

    font-weight: bold;

    line-height: 1.5;

    margin-bottom: 15px;
}

.row {

    display: flex;

    justify-content: space-between;

    gap: 15px;

    padding: 10px 0;

    border-bottom:
        1px solid #ddd;
}

.row:last-child {

    border-bottom: none;
}

.label {

    color: #666;
}

.value {

    font-weight: bold;

    text-align: right;
}

.live {

    color: #dc2626;
}

.starting {

    color: #ea580c;
}

.ready {

    color: #d97706;
}

.active {

    color: #16a34a;
}

.inactive {

    color: #d97706;
}

.health-good {

    color: #16a34a;
}

.health-bad {

    color: #dc2626;
}

.id {

    font-size: 11px;

    word-break: break-all;
}

.button {

    width: 100%;

    border: none;

    border-radius: 12px;

    padding: 17px;

    margin-top: 15px;

    font-size: 18px;

    font-weight: bold;

    cursor: pointer;
}

.button:disabled {

    opacity: .55;

    cursor: not-allowed;
}

.start-button {

    background: #16a34a;

    color: white;
}

.end-button {

    background: #dc2626;

    color: white;
}

.refresh-button {

    background: #2563eb;

    color: white;
}

.logout-button {

    display: block;

    width: 100%;

    padding: 16px;

    margin-top: 12px;

    border-radius: 12px;

    background: #666;

    color: white;

    text-align: center;

    text-decoration: none;

    font-weight: bold;
}

.warning {

    margin-top: 15px;

    padding: 15px;

    background: #fff7ed;

    color: #9a3412;

    border-radius: 12px;

    line-height: 1.6;
}

.info {

    margin-top: 15px;

    padding: 15px;

    background: #eff6ff;

    color: #1d4ed8;

    border-radius: 12px;

    line-height: 1.6;
}

.message {

    display: none;

    margin-top: 15px;

    padding: 14px;

    border-radius: 12px;

    line-height: 1.5;

    font-weight: bold;
}

.message.show {

    display: block;
}

.message.success {

    background: #dcfce7;

    color: #166534;
}

.message.error {

    background: #fee2e2;

    color: #991b1b;
}

.empty {

    text-align: center;

    padding: 35px;

    color: #777;
}

.footer {

    text-align: center;

    color: #777;

    font-size: 13px;

    margin-top: 10px;
}

@media (max-width: 600px) {

    .container {

        width: 94%;
    }

    .row {

        flex-direction: column;

        align-items: flex-start;

        gap: 5px;
    }

    .value {

        text-align: left;
    }

    .button {

        padding: 19px;
    }
}

</style>

</head>

<body>

<div class="container">

<div class="header">

<h1>
GETWIN YouTube Controller
</h1>

<p>
YouTube Live 控制台 V1.2
</p>

</div>


<div class="card">

<h2>
YouTube 頻道
</h2>

<div
    id="channel"
    class="channel"
>

<div class="loading">
讀取中...
</div>

</div>

</div>


<div class="card">

<h2>
目前直播
</h2>

<div id="broadcasts">

<div class="loading">
正在取得 YouTube 直播資料...
</div>

</div>

</div>


<div class="card">

<button
    id="refreshButton"
    class="button refresh-button"
    onclick="loadStatus()"
>
🔄 重新整理
</button>

<div class="footer">
每 5 秒自動更新
</div>

<a
    href="/logout"
    class="logout-button"
>
登出 Google
</a>

</div>

</div>


<script>

var actionInProgress = false;

var refreshTimer = null;


// ============================================================
// Escape
// ============================================================

function escapeHtml(value) {

    if (
        value === null ||
        value === undefined
    ) {
        return '';
    }

    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}


// ============================================================
// Broadcast Status
// ============================================================

function getBroadcastText(status) {

    var map = {
        created: '🟡 已建立',
        ready: '🟡 準備就緒',
        testing: '🟡 測試中',
        testStarting: '🟡 測試啟動中',
        liveStarting: '🟠 直播啟動中',
        live: '🔴 直播中'
    };

    return map[status] || '⚪ ' + (status || '未知');
}


function getBroadcastClass(status) {

    if (status === 'live') {
        return 'live';
    }

    if (status === 'liveStarting') {
        return 'starting';
    }

    return 'ready';
}


// ============================================================
// Stream Status
// ============================================================

function getStreamText(status) {

    var map = {
        active: '🟢 串流正常',
        ready: '🟡 串流準備就緒',
        inactive: '🟠 串流未啟用',
        created: '⚪ 串流已建立',
        error: '🔴 串流錯誤'
    };

    return map[status] || '⚪ ' + (status || '未知');
}


function getStreamClass(status) {

    if (status === 'active') {
        return 'active';
    }

    if (status === 'inactive') {
        return 'inactive';
    }

    if (status === 'error') {
        return 'health-bad';
    }

    return 'ready';
}


// ============================================================
// Health
// ============================================================

function getHealthText(status) {

    var map = {
        good: '🟢 訊號良好',
        noData: '⚪ 尚無訊號',
        bad: '🔴 訊號異常'
    };

    return map[status] || '⚪ ' + (status || '未知');
}


function getHealthClass(status) {

    if (status === 'good') {
        return 'health-good';
    }

    if (status === 'bad') {
        return 'health-bad';
    }

    return '';
}


// ============================================================
// Load Status
// ============================================================

async function loadStatus() {

    if (actionInProgress) {
        return;
    }

    try {

        var response =
            await fetch(
                '/api/status',
                {
                    method: 'GET',
                    cache: 'no-store',
                    credentials: 'same-origin'
                }
            );

        var data =
            await response.json();

        if (
            !response.ok ||
            !data.success
        ) {

            throw new Error(
                data.message ||
                '取得 YouTube 狀態失敗'
            );
        }

        renderChannel(
            data.channel
        );

        renderBroadcasts(
            data.broadcasts || []
        );

    } catch (error) {

        console.error(error);

        document.getElementById(
            'channel'
        ).innerHTML =
            '<div class="error">' +
            '❌ 取得 YouTube 資料失敗<br><br>' +
            escapeHtml(
                error.message
            ) +
            '</div>';

        document.getElementById(
            'broadcasts'
        ).innerHTML =
            '<div class="error">' +
            '❌ 無法取得直播清單<br><br>' +
            escapeHtml(
                error.message
            ) +
            '</div>';
    }
}


// ============================================================
// Render Channel
// ============================================================

function renderChannel(channel) {

    var element =
        document.getElementById(
            'channel'
        );

    if (!channel) {

        element.innerHTML =
            '⚪ 找不到 YouTube 頻道';

        return;
    }

    element.innerHTML =
        escapeHtml(
            channel.title
        ) +
        '<div style="font-size:12px;color:#777;margin-top:7px;">' +
        'Channel ID：' +
        escapeHtml(
            channel.id
        ) +
        '</div>';
}


// ============================================================
// Render Broadcasts
// ============================================================

function renderBroadcasts(
    broadcasts
) {

    var container =
        document.getElementById(
            'broadcasts'
        );

    if (
        broadcasts.length === 0
    ) {

        container.innerHTML =
            '<div class="empty">' +
            '⚪ 目前沒有可控制的直播' +
            '</div>';

        return;
    }

    var html = '';

    broadcasts.forEach(
        function (broadcast) {

            var status =
                broadcast.status;

            var stream =
                broadcast.stream;

            var streamActive =
                stream &&
                stream.status === 'active';

            var messageId =
                'message-' +
                broadcast.id;

            html +=
                '<div class="broadcast">';

            html +=
                '<div class="title">' +
                escapeHtml(
                    broadcast.title
                ) +
                '</div>';

            html +=
                '<div class="row">' +
                '<div class="label">Broadcast 狀態</div>' +
                '<div class="value ' +
                getBroadcastClass(status) +
                '">' +
                escapeHtml(
                    getBroadcastText(status)
                ) +
                '</div>' +
                '</div>';

            html +=
                '<div class="row">' +
                '<div class="label">Stream 狀態</div>' +
                '<div class="value ' +
                (
                    stream
                        ? getStreamClass(
                            stream.status
                        )
                        : ''
                ) +
                '">' +
                (
                    stream
                        ? escapeHtml(
                            getStreamText(
                                stream.status
                            )
                        )
                        : '⚪ 無綁定 Stream'
                ) +
                '</div>' +
                '</div>';

            html +=
                '<div class="row">' +
                '<div class="label">Stream Health</div>' +
                '<div class="value ' +
                (
                    stream
                        ? getHealthClass(
                            stream.health
                        )
                        : ''
                ) +
                '">' +
                (
                    stream &&
                    stream.health
                        ? escapeHtml(
                            getHealthText(
                                stream.health
                            )
                        )
                        : '⚪ 尚無訊號'
                ) +
                '</div>' +
                '</div>';

            html +=
                '<div class="row">' +
                '<div class="label">Broadcast ID</div>' +
                '<div class="value id">' +
                escapeHtml(
                    broadcast.id
                ) +
                '</div>' +
                '</div>';

            html +=
                '<div id="' +
                escapeHtml(
                    messageId
                ) +
                '" class="message"></div>';


            // ------------------------------------------------
            // LIVE
            // ------------------------------------------------

            if (
                status === 'live'
            ) {

                html +=
                    '<button ' +
                    'class="button end-button" ' +
                    'onclick="endLive(\\'' +
                    escapeHtml(
                        broadcast.id
                    ) +
                    '\\', this)">' +
                    '■ 結束直播' +
                    '</button>';
            }


            // ------------------------------------------------
            // LIVE STARTING
            // ------------------------------------------------

            else if (
                status === 'liveStarting'
            ) {

                html +=
                    '<div class="info">' +
                    '⏳ YouTube 正在啟動直播。<br>' +
                    '請稍候，系統會自動更新。' +
                    '</div>';
            }


            // ------------------------------------------------
            // TEST STARTING
            // ------------------------------------------------

            else if (
                status === 'testStarting'
            ) {

                html +=
                    '<div class="info">' +
                    '⏳ YouTube 正在啟動測試。<br>' +
                    '請稍候，系統會自動更新。' +
                    '</div>';
            }


            // ------------------------------------------------
            // READY / TESTING
            // ------------------------------------------------

            else if (
                status === 'ready' ||
                status === 'testing'
            ) {

                if (
                    streamActive
                ) {

                    html +=
                        '<button ' +
                        'class="button start-button" ' +
                        'onclick="startLive(\\'' +
                        escapeHtml(
                            broadcast.id
                        ) +
                        '\\', this)">' +
                        '▶ 開始直播' +
                        '</button>';

                } else {

                    html +=
                        '<div class="warning">' +
                        '⚠️ 目前無法開始直播<br><br>' +
                        'Stream 尚未 ACTIVE。<br>' +
                        '請確認 vMix / OBS 正在送出訊號。' +
                        '</div>';
                }
            }

            html +=
                '</div>';
        }
    );

    container.innerHTML =
        html;
}


// ============================================================
// Show Message
// ============================================================

function showMessage(
    broadcastId,
    message,
    success
) {

    var element =
        document.getElementById(
            'message-' +
            broadcastId
        );

    if (!element) {
        return;
    }

    element.className =
        success
            ? 'message show success'
            : 'message show error';

    element.innerText =
        message;
}


// ============================================================
// Start Live
// ============================================================

async function startLive(
    broadcastId,
    button
) {

    if (actionInProgress) {
        return;
    }

    var confirmed =
        confirm(
            '確定要開始這一場 YouTube 直播嗎？\\n\\n' +
            '請確認 vMix / OBS 正在送出訊號。'
        );

    if (!confirmed) {
        return;
    }

    actionInProgress = true;

    button.disabled = true;

    button.innerText =
        '⏳ 正在送出開播指令...';

    try {

        var response =
            await fetch(
                '/api/start-live/' +
                encodeURIComponent(
                    broadcastId
                ),
                {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        'Content-Type':
                            'application/json'
                    }
                }
            );

        var data =
            await response.json();

        if (
            !response.ok ||
            !data.success
        ) {

            throw new Error(
                data.message ||
                '開播失敗'
            );
        }

        showMessage(
            broadcastId,
            '🟢 ' + data.message,
            true
        );

        button.innerText =
            '⏳ 等待 YouTube 進入 LIVE...';

        setTimeout(
            loadStatus,
            3000
        );

    } catch (error) {

        console.error(error);

        showMessage(
            broadcastId,
            '❌ ' + error.message,
            false
        );

        button.disabled = false;

        button.innerText =
            '▶ 開始直播';

    } finally {

        actionInProgress = false;
    }
}


// ============================================================
// End Live
// ============================================================

async function endLive(
    broadcastId,
    button
) {

    if (actionInProgress) {
        return;
    }

    var confirmed =
        confirm(
            '⚠️ 確定要結束這一場 YouTube 直播嗎？\\n\\n' +
            '結束後這場直播會進入 COMPLETE。'
        );

    if (!confirmed) {
        return;
    }

    actionInProgress = true;

    button.disabled = true;

    button.innerText =
        '⏳ 正在送出結束指令...';

    try {

        var response =
            await fetch(
                '/api/end-live/' +
                encodeURIComponent(
                    broadcastId
                ),
                {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        'Content-Type':
                            'application/json'
                    }
                }
            );

        var data =
            await response.json();

        if (
            !response.ok ||
            !data.success
        ) {

            throw new Error(
                data.message ||
                '結束直播失敗'
            );
        }

        showMessage(
            broadcastId,
            '⚪ ' + data.message,
            true
        );

        button.innerText =
            '⏳ 等待 YouTube 完成關播...';

        setTimeout(
            loadStatus,
            3000
        );

    } catch (error) {

        console.error(error);

        showMessage(
            broadcastId,
            '❌ ' + error.message,
            false
        );

        button.disabled = false;

        button.innerText =
            '■ 結束直播';

    } finally {

        actionInProgress = false;
    }
}


// ============================================================
// Auto Refresh
// ============================================================

refreshTimer =
    setInterval(
        function () {

            if (!actionInProgress) {
                loadStatus();
            }

        },
        5000
    );


// ============================================================
// Initial Load
// ============================================================

loadStatus();

</script>

</body>

</html>
`;
}


// ============================================================
// 首頁
// ============================================================

app.get(
    '/',
    function (req, res) {

        const loggedIn =
            Boolean(
                req.session &&
                req.session.tokens
            );

        if (!loggedIn) {

            return res.send(
                getLoginPage()
            );
        }

        return res.send(
            getControllerPage()
        );
    }
);


// ============================================================
// Server
// ============================================================

app.listen(
    PORT,
    '0.0.0.0',
    function () {

        console.log('');
        console.log(
            '========================================'
        );

        console.log(
            ' GETWIN YouTube Controller'
        );

        console.log(
            ' Windows Server V1.2'
        );

        console.log(
            ' http://localhost:' + PORT
        );

        console.log(
            ' OAuth Redirect: ' +
            GOOGLE_REDIRECT_URI
        );

        console.log(
            '========================================'
        );

    }
);