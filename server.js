require('dotenv').config();

const express = require('express');
const session = require('express-session');
const { google } = require('googleapis');

const app = express();

// ============================================================
// Server
// ============================================================

const PORT = Number(
    process.env.PORT || 3000
);

// ============================================================
// Environment
// ============================================================

const SESSION_SECRET =
    process.env.SESSION_SECRET ||
    'GETWIN-YOUTUBE-CONTROLLER-SECRET';

const GOOGLE_CLIENT_ID =
    process.env.GOOGLE_CLIENT_ID;

const GOOGLE_CLIENT_SECRET =
    process.env.GOOGLE_CLIENT_SECRET;

// Render 雲端會從 Environment Variable 取得
// Windows 本機如果沒有設定，則使用 localhost

const GOOGLE_REDIRECT_URI =
    process.env.GOOGLE_REDIRECT_URI ||
    'http://localhost:3000/oauth2callback';

// ============================================================
// Google OAuth Client
// ============================================================

const oauth2Client =
    new google.auth.OAuth2(
        GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET,
        GOOGLE_REDIRECT_URI
    );

// ============================================================
// Environment Detection
// ============================================================

const IS_PRODUCTION =
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.RENDER);

// Render 使用反向代理
if (IS_PRODUCTION) {
    app.set('trust proxy', 1);
}

// ============================================================
// Express
// ============================================================

app.use(
    express.json()
);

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

        secret:
            SESSION_SECRET,

        resave:
            false,

        saveUninitialized:
            false,

        cookie: {

            httpOnly:
                true,

            secure:
                IS_PRODUCTION,

            sameSite:
                'lax',

            maxAge:
                7 * 24 * 60 * 60 * 1000

        }

    })
);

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

        version:
            'v3',

        auth:
            oauth2Client

    });

}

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

        .replace(
            /&/g,
            '&amp;'
        )

        .replace(
            /</g,
            '&lt;'
        )

        .replace(
            />/g,
            '&gt;'
        )

        .replace(
            /"/g,
            '&quot;'
        )

        .replace(
            /'/g,
            '&#039;'
        );

}

// ============================================================
// API Error Message
// ============================================================

function getApiErrorMessage(error) {

    if (
        error &&
        error.response &&
        error.response.data
    ) {

        const data =
            error.response.data;

        if (
            data.error &&
            data.error.errors &&
            data.error.errors.length > 0
        ) {

            const detail =
                data.error.errors[0];

            if (
                detail.reason ===
                'errorStreamInactive'
            ) {

                return (
                    'Stream 尚未啟用，' +
                    'YouTube 目前沒有收到有效串流訊號。'
                );

            }

            if (
                detail.reason ===
                'invalidTransition'
            ) {

                return (
                    '目前的直播狀態無法進行這個操作。'
                );

            }

            if (
                detail.reason ===
                'redundantTransition'
            ) {

                return (
                    'YouTube 正在處理相同的狀態轉換，' +
                    '請稍候。'
                );

            }

            if (
                detail.reason ===
                'liveStreamingNotEnabled'
            ) {

                return (
                    '這個 YouTube 頻道目前沒有啟用直播功能。'
                );

            }

            if (
                detail.reason ===
                'insufficientLivePermissions'
            ) {

                return (
                    '目前 Google 帳號沒有足夠的 YouTube 直播權限。'
                );

            }

            if (
                detail.reason ===
                'concurrentBroadcastsExceedLimit'
            ) {

                return (
                    '已達 YouTube 同時直播數量上限。'
                );

            }

            if (
                detail.reason ===
                'rateLimitExceeded'
            ) {

                return (
                    'YouTube API 請求次數過多，請稍候再試。'
                );

            }

        }

        if (
            data.error &&
            data.error.message
        ) {

            return data.error.message;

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
// Broadcast Status
// ============================================================

function broadcastStatusText(status) {

    const map = {

        created:
            '🟡 已建立',

        ready:
            '🟡 準備就緒',

        testing:
            '🟡 測試中',

        testStarting:
            '🟡 測試啟動中',

        liveStarting:
            '🟠 直播啟動中',

        live:
            '🔴 直播中',

        complete:
            '⚪ 已結束',

        revoked:
            '⚫ 已撤銷'

    };

    return (
        map[status] ||
        status ||
        '未知'
    );

}

// ============================================================
// Stream Status
// ============================================================

function streamStatusText(status) {

    const map = {

        active:
            '🟢 串流正常',

        ready:
            '🟡 串流準備就緒',

        inactive:
            '🟠 串流未啟用',

        created:
            '⚪ 串流已建立',

        error:
            '🔴 串流錯誤'

    };

    return (
        map[status] ||
        status ||
        '未知'
    );

}

// ============================================================
// Health Status
// ============================================================

function healthStatusText(status) {

    const map = {

        good:
            '🟢 訊號良好',

        noData:
            '⚪ 尚無訊號',

        bad:
            '🔴 訊號異常'

    };

    return (
        map[status] ||
        status ||
        '未知'
    );

}

// ============================================================
// Broadcast CSS
// ============================================================

function broadcastStatusClass(status) {

    if (
        status === 'live'
    ) {

        return 'status-live';

    }

    if (
        status === 'liveStarting'
    ) {

        return 'status-starting';

    }

    if (
        status === 'complete'
    ) {

        return 'status-complete';

    }

    return 'status-ready';

}

// ============================================================
// Stream CSS
// ============================================================

function streamStatusClass(status) {

    if (
        status === 'active'
    ) {

        return 'status-active';

    }

    if (
        status === 'inactive'
    ) {

        return 'status-inactive';

    }

    if (
        status === 'error'
    ) {

        return 'status-error';

    }

    return 'status-ready';

}

// ============================================================
// Get Stream By ID
// ============================================================

async function getStreamById(
    youtube,
    streamId
) {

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

            id:
                streamId

        });

    const streams =
        response.data.items || [];

    if (
        streams.length === 0
    ) {

        return null;

    }

    const item =
        streams[0];

    return {

        id:
            item.id,

        title:
            item.snippet
                ? item.snippet.title
                : '',

        status:
            item.status
                ? item.status.streamStatus
                : null,

        health:
            item.status &&
            item.status.healthStatus

                ? item.status
                    .healthStatus
                    .status

                : null

    };

}

// ============================================================
// Get All Broadcasts
// ============================================================

async function getBroadcasts(youtube) {

    const response =
        await youtube.liveBroadcasts.list({

            part: [
                'id',
                'snippet',
                'contentDetails',
                'status'
            ],

            mine:
                true,

            broadcastType:
                'event',

            maxResults:
                50

        });

    const broadcasts =
        response.data.items || [];

    const available =
        broadcasts.filter(
            function (broadcast) {

                const status =
                    broadcast.status &&
                    broadcast.status.lifeCycleStatus;

                return [

                    'created',
                    'ready',
                    'testing',
                    'testStarting',
                    'liveStarting',
                    'live'

                ].includes(status);

            }
        );

    const result = [];

    for (
        const broadcast
        of available
    ) {

        const streamId =
            broadcast.contentDetails &&
            broadcast.contentDetails.boundStreamId;

        const stream =
            await getStreamById(
                youtube,
                streamId
            );

        result.push({

            id:
                broadcast.id,

            title:
                broadcast.snippet
                    ? broadcast.snippet.title
                    : '',

            scheduledStartTime:
                broadcast.snippet &&
                broadcast.snippet.scheduledStartTime
                    ? broadcast.snippet.scheduledStartTime
                    : null,

            status:
                broadcast.status
                    ? broadcast.status.lifeCycleStatus
                    : null,

            privacyStatus:
                broadcast.status
                    ? broadcast.status.privacyStatus
                    : null,

            stream:
                stream

        });

    }

    return result;

}

// ============================================================
// Get Single Broadcast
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

            id:
                broadcastId

        });

    const broadcasts =
        response.data.items || [];

    if (
        broadcasts.length === 0
    ) {

        return null;

    }

    const broadcast =
        broadcasts[0];

    const streamId =
        broadcast.contentDetails &&
        broadcast.contentDetails.boundStreamId;

    const stream =
        await getStreamById(
            youtube,
            streamId
        );

    return {

        id:
            broadcast.id,

        title:
            broadcast.snippet
                ? broadcast.snippet.title
                : '',

        status:
            broadcast.status
                ? broadcast.status.lifeCycleStatus
                : null,

        privacyStatus:
            broadcast.status
                ? broadcast.status.privacyStatus
                : null,

        stream:
            stream

    };

}

// ============================================================
// Health Check
// ============================================================

app.get(
    '/health',
    function (req, res) {

        res.status(200).json({

            success:
                true,

            service:
                'GETWIN YouTube Controller',

            status:
                'ok'

        });

    }
);

// ============================================================
// API Status
// ============================================================

app.get(
    '/api/status',
    async function (req, res) {

        try {

            if (
                !req.session ||
                !req.session.tokens
            ) {

                return res
                    .status(401)
                    .json({

                        success:
                            false,

                        message:
                            '尚未登入 Google。'

                    });

            }

            const youtube =
                getYouTubeClient(req);

            const channelResponse =
                await youtube.channels.list({

                    part: [
                        'snippet'
                    ],

                    mine:
                        true

                });

            const channels =
                channelResponse.data.items || [];

            const channel =
                channels.length > 0
                    ? channels[0]
                    : null;

            const broadcasts =
                await getBroadcasts(
                    youtube
                );

            return res.json({

                success:
                    true,

                channel:
                    channel
                        ? {
                            id:
                                channel.id,

                            title:
                                channel.snippet
                                    ? channel.snippet.title
                                    : ''
                        }
                        : null,

                broadcasts:
                    broadcasts

            });

        } catch (error) {

            console.error(
                'API Status Error:',
                error
            );

            return res
                .status(500)
                .json({

                    success:
                        false,

                    message:
                        getApiErrorMessage(
                            error
                        )

                });

        }

    }
);

// ============================================================
// Home
// ============================================================

app.get(
    '/',
    async function (req, res) {

        // ----------------------------------------------------
        // Login Page
        // ----------------------------------------------------

        if (
            !req.session ||
            !req.session.tokens
        ) {

            return res.send(`<!DOCTYPE html>

<html lang="zh-Hant">

<head>

<meta charset="UTF-8">

<meta
    name="viewport"
    content="width=device-width, initial-scale=1.0"
>

<title>
GETWIN YouTube Controller
</title>

<style>

* {
    box-sizing: border-box;
}

body {

    margin: 0;

    font-family:
        -apple-system,
        BlinkMacSystemFont,
        "Segoe UI",
        sans-serif;

    background:
        #f4f6f8;

    color:
        #222;

}

.container {

    width:
        min(900px, 94%);

    margin:
        auto;

    padding:
        30px 0;

}

.login-card {

    background:
        white;

    padding:
        40px;

    border-radius:
        20px;

    box-shadow:
        0 8px 30px
        rgba(0,0,0,.08);

}

.login-button {

    display:
        block;

    width:
        100%;

    margin-top:
        25px;

    padding:
        18px;

    border-radius:
        12px;

    background:
        #2563eb;

    color:
        white;

    text-align:
        center;

    text-decoration:
        none;

    font-size:
        18px;

    font-weight:
        bold;

}

</style>

</head>

<body>

<div class="container">

    <div class="login-card">

        <h1>
            GETWIN YouTube Controller
        </h1>

        <p>
            V1.3 Cloud Server
        </p>

        <a
            href="/auth/google"
            class="login-button"
        >
            使用 Google 登入
        </a>

    </div>

</div>

</body>

</html>`);

        }

        // ----------------------------------------------------
        // Logged In
        // ----------------------------------------------------

        try {

            const youtube =
                getYouTubeClient(req);

            // ------------------------------------------------
            // Channel
            // ------------------------------------------------

            const channelResponse =
                await youtube.channels.list({

                    part: [
                        'snippet'
                    ],

                    mine:
                        true

                });

            const channels =
                channelResponse.data.items || [];

            const channel =
                channels.length > 0
                    ? channels[0]
                    : null;

            // ------------------------------------------------
            // Broadcasts
            // ------------------------------------------------

            const broadcasts =
                await getBroadcasts(
                    youtube
                );

            // ------------------------------------------------
            // HTML
            // ------------------------------------------------

            let html = `<!DOCTYPE html>

<html lang="zh-Hant">

<head>

<meta charset="UTF-8">

<meta
    name="viewport"
    content="width=device-width, initial-scale=1.0"
>

<title>
GETWIN YouTube Controller
</title>

<style>

* {
    box-sizing:
        border-box;
}

body {

    margin:
        0;

    font-family:
        -apple-system,
        BlinkMacSystemFont,
        "Segoe UI",
        sans-serif;

    background:
        #f4f6f8;

    color:
        #222;

}

.container {

    width:
        min(920px, 94%);

    margin:
        auto;

    padding:
        18px 0 50px;

}

.header {

    background:
        #111;

    color:
        white;

    padding:
        25px;

    border-radius:
        18px;

    margin-bottom:
        18px;

}

.header h1 {

    margin:
        0 0 8px;

    font-size:
        27px;

}

.header p {

    margin:
        0;

    color:
        #bbb;

}

.card {

    background:
        white;

    padding:
        24px;

    border-radius:
        18px;

    margin-bottom:
        18px;

    box-shadow:
        0 6px 25px
        rgba(0,0,0,.06);

}

.channel-box {

    background:
        #f5f5f5;

    padding:
        18px;

    border-radius:
        13px;

}

.channel-name {

    font-size:
        25px;

    font-weight:
        bold;

}

.broadcast {

    background:
        #f8f8f8;

    padding:
        21px;

    border-radius:
        15px;

    margin-top:
        16px;

    border:
        1px solid #e8e8e8;

}

.broadcast-title {

    font-size:
        21px;

    font-weight:
        bold;

    line-height:
        1.45;

    margin-bottom:
        15px;

}

.status-badge {

    font-weight:
        bold;

}

.status-ready {

    color:
        #d97706;

}

.status-starting {

    color:
        #ea580c;

}

.status-live {

    color:
        #dc2626;

}

.status-complete {

    color:
        #666;

}

.status-active {

    color:
        #16a34a;

}

.status-inactive {

    color:
        #d97706;

}

.status-error {

    color:
        #dc2626;

}

.row {

    display:
        flex;

    justify-content:
        space-between;

    align-items:
        center;

    gap:
        20px;

    padding:
        11px 0;

    border-bottom:
        1px solid #ddd;

}

.label {

    color:
        #666;

}

.value {

    font-weight:
        bold;

    text-align:
        right;

}

.id-text {

    font-size:
        12px;

    word-break:
        break-all;

}

.button {

    width:
        100%;

    border:
        none;

    padding:
        17px;

    border-radius:
        12px;

    margin-top:
        15px;

    font-size:
        18px;

    font-weight:
        bold;

    cursor:
        pointer;

}

.button:disabled {

    opacity:
        .65;

    cursor:
        not-allowed;

}

.start-button {

    background:
        #16a34a;

    color:
        white;

}

.end-button {

    background:
        #dc2626;

    color:
        white;

}

.refresh-button {

    background:
        #2563eb;

    color:
        white;

}

.logout-button {

    display:
        block;

    width:
        100%;

    margin-top:
        14px;

    padding:
        16px;

    border-radius:
        12px;

    background:
        #666;

    color:
        white;

    text-align:
        center;

    text-decoration:
        none;

    font-weight:
        bold;

}

.warning {

    margin-top:
        15px;

    padding:
        15px;

    border-radius:
        11px;

    background:
        #fff7ed;

    color:
        #9a3412;

    font-size:
        14px;

    line-height:
        1.6;

}

.info {

    margin-top:
        15px;

    padding:
        15px;

    border-radius:
        11px;

    background:
        #eff6ff;

    color:
        #1d4ed8;

    font-size:
        14px;

    line-height:
        1.6;

}

.message {

    display:
        none;

    margin-top:
        15px;

    padding:
        15px;

    border-radius:
        11px;

    font-weight:
        bold;

    line-height:
        1.5;

}

.message.success {

    display:
        block;

    background:
        #dcfce7;

    color:
        #166534;

}

.message.error {

    display:
        block;

    background:
        #fee2e2;

    color:
        #991b1b;

}

.auto-refresh {

    text-align:
        center;

    color:
        #777;

    font-size:
        13px;

    margin-top:
        10px;

}

.empty {

    text-align:
        center;

    color:
        #777;

    padding:
        35px 10px;

}

@media (
    max-width: 600px
) {

    .container {

        width:
            94%;

        padding-top:
            10px;

    }

    .card {

        padding:
            18px;

    }

    .header {

        padding:
            20px;

    }

    .header h1 {

        font-size:
            23px;

    }

    .broadcast {

        padding:
            17px;

    }

    .broadcast-title {

        font-size:
            19px;

    }

    .row {

        flex-direction:
            column;

        align-items:
            flex-start;

        gap:
            5px;

    }

    .value {

        text-align:
            left;

    }

    .button {

        padding:
            19px;

        font-size:
            19px;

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
            YouTube Live 遠端控制台 V1.3
        </p>

    </div>

    <div class="card">

        <h2>
            YouTube 頻道
        </h2>

        <div class="channel-box">

            <div class="channel-name">

                ${
                    escapeHtml(
                        channel
                            ? channel.snippet.title
                            : '未知頻道'
                    )
                }

            </div>

        </div>

    </div>

    <div class="card">

        <h2>
            直播清單
        </h2>
`;

            // ------------------------------------------------
            // Empty
            // ------------------------------------------------

            if (
                broadcasts.length === 0
            ) {

                html += `

                    <div class="empty">

                        ⚪ 目前沒有可控制的直播

                    </div>

                `;

            }

            // ------------------------------------------------
            // Broadcast Cards
            // ------------------------------------------------

            for (
                const broadcast
                of broadcasts
            ) {

                const status =
                    broadcast.status;

                const stream =
                    broadcast.stream;

                const streamActive =
                    stream &&
                    stream.status ===
                    'active';

                html += `

<div
    class="broadcast"
    data-broadcast-id="${escapeHtml(
        broadcast.id
    )}"
>

    <div class="broadcast-title">

        ${escapeHtml(
            broadcast.title
        )}

    </div>

    <div class="row">

        <div class="label">
            Broadcast 狀態
        </div>

        <div
            class="
                value
                status-badge
                ${broadcastStatusClass(
                    status
                )}
            "
        >

            ${escapeHtml(
                broadcastStatusText(
                    status
                )
            )}

        </div>

    </div>

    <div class="row">

        <div class="label">
            Stream 狀態
        </div>

        <div
            class="
                value
                status-badge
                ${
                    stream
                        ? streamStatusClass(
                            stream.status
                        )
                        : ''
                }
            "
        >

            ${
                stream

                    ? escapeHtml(
                        streamStatusText(
                            stream.status
                        )
                    )

                    : '⚪ 無綁定 Stream'
            }

        </div>

    </div>

    <div class="row">

        <div class="label">
            Stream Health
        </div>

        <div class="value">

            ${
                stream &&
                stream.health

                    ? escapeHtml(
                        healthStatusText(
                            stream.health
                        )
                    )

                    : '⚪ 尚無訊號'
            }

        </div>

    </div>

    <div class="row">

        <div class="label">
            Broadcast ID
        </div>

        <div class="value id-text">

            ${escapeHtml(
                broadcast.id
            )}

        </div>

    </div>

    <div
        id="message-${escapeHtml(
            broadcast.id
        )}"
        class="message"
    ></div>

`;

                // ------------------------------------------------
                // LIVE
                // ------------------------------------------------

                if (
                    status ===
                    'live'
                ) {

                    html +=
                        '<button ' +
                        'class="button end-button" ' +
                        'onclick="endLive(\'' +
                        escapeHtml(
                            broadcast.id
                        ) +
                        '\', this)">' +
                        '■ 結束直播' +
                        '</button>';

                }

                // ------------------------------------------------
                // LIVE STARTING
                // ------------------------------------------------

                else if (
                    status ===
                    'liveStarting'
                ) {

                    html += `

    <div class="info">

        ⏳ YouTube 正在啟動直播。

        <br>

        請稍候，系統會自動檢查狀態。

    </div>

`;

                }

                // ------------------------------------------------
                // TEST STARTING
                // ------------------------------------------------

                else if (
                    status ===
                    'testStarting'
                ) {

                    html += `

    <div class="info">

        ⏳ YouTube 正在啟動測試。

        <br>

        系統會自動更新狀態。

    </div>

`;

                }

                // ------------------------------------------------
                // READY / TESTING / CREATED
                // ------------------------------------------------

                else if (
                    [
                        'ready',
                        'testing',
                        'created'
                    ].includes(status)
                ) {

                    if (
                        streamActive
                    ) {

                        html +=
                            '<button ' +
                            'class="button start-button" ' +
                            'onclick="startLive(\'' +
                            escapeHtml(
                                broadcast.id
                            ) +
                            '\', this)">' +
                            '▶ 開始直播' +
                            '</button>';

                    } else {

                        html += `

    <div class="warning">

        ⚠️ 目前無法開始直播

        <br><br>

        Stream 尚未 ACTIVE。

        <br>

        請確認 vMix / OBS
        正在送出訊號。

    </div>

`;

                    }

                }

                html += `

</div>

`;

            }

            html += `

    </div>

    <div class="card">

        <button
            class="button refresh-button"
            onclick="location.reload()"
        >
            🔄 立即重新整理
        </button>

        <div class="auto-refresh">

            系統每 5 秒自動更新直播狀態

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

const AUTO_REFRESH_MS =
    5000;

let actionInProgress =
    false;

// ============================================================
// Auto Refresh
// ============================================================

setInterval(
    function () {

        if (
            !actionInProgress
        ) {

            location.reload();

        }

    },
    AUTO_REFRESH_MS
);

// ============================================================
// Start Live
// ============================================================

async function startLive(
    broadcastId,
    button
) {

    const confirmed =
        confirm(
            '確定要開始這一場 YouTube 直播嗎？\\n\\n' +
            '請確認 vMix / OBS 正在送出訊號。'
        );

    if (
        !confirmed
    ) {

        return;

    }

    actionInProgress =
        true;

    const message =
        document.getElementById(
            'message-' +
            broadcastId
        );

    button.disabled =
        true;

    button.innerText =
        '⏳ 正在送出開播指令...';

    try {

        const response =
            await fetch(
                '/api/start-live/' +
                encodeURIComponent(
                    broadcastId
                ),
                {
                    method:
                        'POST',

                    headers: {
                        'Content-Type':
                            'application/json'
                    }
                }
            );

        const data =
            await response.json();

        if (
            data.success
        ) {

            message.className =
                'message success';

            message.innerText =
                '🟢 開播指令已送出，' +
                '正在等待 YouTube 進入 LIVE。';

            return;

        }

        message.className =
            'message error';

        message.innerText =
            '❌ ' +
            data.message;

        button.disabled =
            false;

        button.innerText =
            '▶ 開始直播';

        actionInProgress =
            false;

    } catch (error) {

        console.error(
            error
        );

        message.className =
            'message error';

        message.innerText =
            '❌ 控制器連線失敗。';

        button.disabled =
            false;

        button.innerText =
            '▶ 開始直播';

        actionInProgress =
            false;

    }

}

// ============================================================
// End Live
// ============================================================

async function endLive(
    broadcastId,
    button
) {

    const confirmed =
        confirm(
            '⚠️ 確定要結束這一場 YouTube 直播嗎？\\n\\n' +
            '結束後這場直播會進入 COMPLETE。'
        );

    if (
        !confirmed
    ) {

        return;

    }

    actionInProgress =
        true;

    const message =
        document.getElementById(
            'message-' +
            broadcastId
        );

    button.disabled =
        true;

    button.innerText =
        '⏳ 正在送出結束指令...';

    try {

        const response =
            await fetch(
                '/api/end-live/' +
                encodeURIComponent(
                    broadcastId
                ),
                {
                    method:
                        'POST',

                    headers: {
                        'Content-Type':
                            'application/json'
                    }
                }
            );

        const data =
            await response.json();

        if (
            data.success
        ) {

            message.className =
                'message success';

            message.innerText =
                '⚪ 結束直播指令已送出，' +
                '正在等待 YouTube 更新狀態。';

            return;

        }

        message.className =
            'message error';

        message.innerText =
            '❌ ' +
            data.message;

        button.disabled =
            false;

        button.innerText =
            '■ 結束直播';

        actionInProgress =
            false;

    } catch (error) {

        console.error(
            error
        );

        message.className =
            'message error';

        message.innerText =
            '❌ 控制器連線失敗。';

        button.disabled =
            false;

        button.innerText =
            '■ 結束直播';

        actionInProgress =
            false;

    }

}

</script>

</body>

</html>
`;

            res.send(
                html
            );

        } catch (error) {

            console.error(
                '取得 YouTube 資料失敗:',
                error
            );

            res
                .status(500)
                .send(`

                    <h1>
                        YouTube API 錯誤
                    </h1>

                    <pre>
${escapeHtml(
    getApiErrorMessage(
        error
    )
)}
                    </pre>

                `);

        }

    }
);

// ============================================================
// API：開始指定 Broadcast
// ============================================================

app.post(
    '/api/start-live/:broadcastId',
    async function (req, res) {

        try {

            if (
                !req.session ||
                !req.session.tokens
            ) {

                return res
                    .status(401)
                    .json({

                        success:
                            false,

                        message:
                            '尚未登入 Google。'

                    });

            }

            const broadcastId =
                req.params.broadcastId;

            const youtube =
                getYouTubeClient(req);

            const broadcast =
                await getBroadcastById(
                    youtube,
                    broadcastId
                );

            if (
                !broadcast
            ) {

                return res
                    .status(404)
                    .json({

                        success:
                            false,

                        message:
                            '找不到指定的 Broadcast。'

                    });

            }

            console.log(
                '----------------------------------------'
            );

            console.log(
                '準備開始直播'
            );

            console.log(
                'Title:',
                broadcast.title
            );

            console.log(
                'Broadcast ID:',
                broadcast.id
            );

            console.log(
                'Broadcast Status:',
                broadcast.status
            );

            console.log(
                'Stream Status:',
                broadcast.stream
                    ? broadcast.stream.status
                    : 'none'
            );

            // ------------------------------------------------
            // Already LIVE
            // ------------------------------------------------

            if (
                broadcast.status ===
                'live'
            ) {

                return res.json({

                    success:
                        true,

                    message:
                        '這場直播目前已經是 LIVE。'

                });

            }

            // ------------------------------------------------
            // Starting
            // ------------------------------------------------

            if (
                broadcast.status ===
                'liveStarting'
            ) {

                return res.json({

                    success:
                        true,

                    message:
                        '這場直播正在啟動中，請稍候。'

                });

            }

            // ------------------------------------------------
            // Allowed statuses
            // ------------------------------------------------

            const allowedStatuses = [

                'ready',
                'testing',
                'created'

            ];

            if (
                !allowedStatuses.includes(
                    broadcast.status
                )
            ) {

                return res
                    .status(400)
                    .json({

                        success:
                            false,

                        message:
                            '這場直播目前無法開始。' +
                            '目前狀態：' +
                            broadcast.status

                    });

            }

            // ------------------------------------------------
            // Stream
            // ------------------------------------------------

            if (
                !broadcast.stream
            ) {

                return res
                    .status(400)
                    .json({

                        success:
                            false,

                        message:
                            '這場 Broadcast 沒有綁定 Stream。'

                    });

            }

            if (
                broadcast.stream.status !==
                'active'
            ) {

                return res
                    .status(400)
                    .json({

                        success:
                            false,

                        message:
                            '無法開始直播。Stream 目前不是 ACTIVE。' +
                            '目前狀態：' +
                            broadcast.stream.status

                    });

            }

            // ------------------------------------------------
            // Transition → LIVE
            // ------------------------------------------------

            const result =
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
                        broadcast.id

                });

            const newStatus =
                result.data.status &&
                result.data.status.lifeCycleStatus;

            console.log(
                '開始直播 API 成功'
            );

            console.log(
                'New Status:',
                newStatus
            );

            console.log(
                '----------------------------------------'
            );

            return res.json({

                success:
                    true,

                message:
                    'YouTube 開播指令已成功送出。',

                broadcastId:
                    broadcast.id,

                status:
                    newStatus

            });

        } catch (error) {

            console.error(
                '開始直播失敗:',
                error
            );

            return res
                .status(500)
                .json({

                    success:
                        false,

                    message:
                        getApiErrorMessage(
                            error
                        )

                });

        }

    }
);

// ============================================================
// API：結束指定 Broadcast
// ============================================================

app.post(
    '/api/end-live/:broadcastId',
    async function (req, res) {

        try {

            if (
                !req.session ||
                !req.session.tokens
            ) {

                return res
                    .status(401)
                    .json({

                        success:
                            false,

                        message:
                            '尚未登入 Google。'

                    });

            }

            const broadcastId =
                req.params.broadcastId;

            const youtube =
                getYouTubeClient(req);

            const broadcast =
                await getBroadcastById(
                    youtube,
                    broadcastId
                );

            if (
                !broadcast
            ) {

                return res
                    .status(404)
                    .json({

                        success:
                            false,

                        message:
                            '找不到指定的 Broadcast。'

                    });

            }

            console.log(
                '----------------------------------------'
            );

            console.log(
                '準備結束直播'
            );

            console.log(
                'Title:',
                broadcast.title
            );

            console.log(
                'Broadcast ID:',
                broadcast.id
            );

            console.log(
                'Broadcast Status:',
                broadcast.status
            );

            // ------------------------------------------------
            // Starting
            // ------------------------------------------------

            if (
                broadcast.status ===
                'liveStarting'
            ) {

                return res
                    .status(400)
                    .json({

                        success:
                            false,

                        message:
                            '直播目前正在啟動中，' +
                            '請等候進入 LIVE 後再結束。'

                    });

            }

            // ------------------------------------------------
            // Must be LIVE
            // ------------------------------------------------

            if (
                broadcast.status !==
                'live'
            ) {

                return res
                    .status(400)
                    .json({

                        success:
                            false,

                        message:
                            '這場直播目前不是 LIVE。' +
                            '目前狀態：' +
                            broadcast.status

                    });

            }

            // ------------------------------------------------
            // Transition → COMPLETE
            // ------------------------------------------------

            const result =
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
                        broadcast.id

                });

            const newStatus =
                result.data.status &&
                result.data.status.lifeCycleStatus;

            console.log(
                '結束直播 API 成功'
            );

            console.log(
                'New Status:',
                newStatus
            );

            console.log(
                '----------------------------------------'
            );

            return res.json({

                success:
                    true,

                message:
                    'YouTube 結束直播指令已成功送出。',

                broadcastId:
                    broadcast.id,

                status:
                    newStatus

            });

        } catch (error) {

            console.error(
                '結束直播失敗:',
                error
            );

            return res
                .status(500)
                .json({

                    success:
                        false,

                    message:
                        getApiErrorMessage(
                            error
                        )

                });

        }

    }
);

// ============================================================
// Google OAuth Login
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

            const result =
                await oauth2Client.getToken(
                    code
                );

            req.session.tokens =
                result.tokens;

            console.log(
                'Google OAuth 登入成功'
            );

            res.redirect(
                '/'
            );

        } catch (error) {

            console.error(
                'OAuth 錯誤:',
                error
            );

            res
                .status(500)
                .send(`

                    <h1>
                        Google OAuth 錯誤
                    </h1>

                    <pre>
${escapeHtml(
    getApiErrorMessage(
        error
    )
)}
                    </pre>

                `);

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

                res.redirect(
                    '/'
                );

            }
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
            ' V1.3 Render / Windows'
        );

        console.log(
            ' Port: ' +
            PORT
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