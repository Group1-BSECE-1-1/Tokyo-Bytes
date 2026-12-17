

import { api } from '../shared/api.js';

/* TOKYO BYTES - CUSTOMER DISPLAY V5 */

const $ = id => document.getElementById(id);

/* LIGHT / DARK MODE — preference is local to this browser */
const THEME_KEY = 'tokyo-display-theme';
const themeButton = $('theme-toggle');

function setTheme(theme) {
    const dark = theme === 'dark';
    const selected = dark ? 'dark' : 'light';
    document.documentElement.dataset.theme = selected;
    themeButton.textContent = dark ? '☀ Light mode' : '☾ Dark mode';
    themeButton.setAttribute('aria-pressed', String(dark));
    themeButton.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    document.querySelector('meta[name="theme-color"]').content = dark ? '#142219' : '#1F3424';
    try { localStorage.setItem(THEME_KEY, selected); } catch {}
}

setTheme(document.documentElement.dataset.theme);
themeButton.addEventListener('click', () => {
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
});



/* =========================================
   DISPLAY CONFIGURATION
========================================= */

const REFRESH_INTERVAL = 3000;

const ANNOUNCEMENT_DURATION = 10000;

const TIME_ZONE = 'Asia/Manila';

const columns = [

    'PAYMENT',

    'PREPARING',

    'READY'
];

/* =========================================
   SYSTEM STATE
========================================= */

let previousReady = new Set();

let previousColumns = new Map();

let initialized = false;

let refreshing = false;

let soundEnabled = false;

let audioContext = null;

let announcementTimer = null;
let announcedOrders = [];

/* =========================================
   LIVE PHILIPPINE DATE AND TIME
========================================= */

function updateClock() {

    const now = new Date();

    $('clock-time').textContent =

        now.toLocaleTimeString('en-PH', {

            hour: 'numeric',

            minute: '2-digit',

            second: '2-digit',

            hour12: true,

            timeZone: TIME_ZONE
        });

    $('clock-date').textContent =

        now.toLocaleDateString('en-PH', {

            weekday: 'long',

            month: 'long',

            day: 'numeric',

            year: 'numeric',

            timeZone: TIME_ZONE
        });
}

updateClock();

setInterval(
    updateClock,
    1000
);

/* =========================================
   CONNECTION STATUS
========================================= */

function setConnection(state, message) {

    const notice = $('notice');

    notice.dataset.state = state;

    const text = $('connection-text');

    if (text.textContent !== message) {

        text.textContent = message;
    }
}

/* UPDATE LAST SUCCESSFUL CONNECTION TIME */

function updateLastConnected() {

    const time = new Date()
        .toLocaleTimeString('en-PH', {

            hour: 'numeric',

            minute: '2-digit',

            second: '2-digit',

            hour12: true,

            timeZone: TIME_ZONE
        });

    $('last-updated').textContent =

        'Last updated: ' + time;
}

/* =========================================
   READY ORDER NOTIFICATION SOUND
========================================= */

function playReadySound() {

    if (

        !soundEnabled ||

        !audioContext ||

        audioContext.state !== 'running'

    ) {

        return;
    }

    try {

        const start =

            audioContext.currentTime + 0.05;

        /*
           Three pleasant ascending notes
           for the restaurant pickup alert.
        */

        const notes = [

            659.25,

            783.99,

            1046.50
        ];

        notes.forEach(

            (frequency, index) => {

                const tone =

                    audioContext.createOscillator();

                const volume =

                    audioContext.createGain();

                const time =

                    start + index * 0.22;

                tone.type = 'sine';

                tone.frequency.value =

                    frequency;

                volume.gain.setValueAtTime(

                    0.001,

                    time
                );

                volume.gain
                    .exponentialRampToValueAtTime(

                        0.15,

                        time + 0.04
                    );

                volume.gain
                    .exponentialRampToValueAtTime(

                        0.001,

                        time + 0.35
                    );

                tone.connect(volume);

                volume.connect(

                    audioContext.destination
                );

                tone.start(time);

                tone.stop(time + 0.36);

                tone.onended = () => {

                    tone.disconnect();

                    volume.disconnect();
                };
            }
        );

    } catch (e) {

        console.warn(

            'Notification sound unavailable:',

            e.message
        );
    }
}

/* =========================================
   SOUND ENABLE AND DISABLE BUTTON
========================================= */

const soundButton = $('sound-toggle');

soundButton.addEventListener(

    'click',

    async () => {

        if (soundEnabled) {

            soundEnabled = false;

            soundButton.textContent =

                '🔇 Enable sound';

            soundButton.setAttribute(

                'aria-pressed',

                'false'
            );

            return;
        }

        soundButton.disabled = true;

        try {

            const Audio =

                window.AudioContext ||

                window.webkitAudioContext;

            if (!Audio) {

                throw Error(

                    'Audio is not supported'
                );
            }

            if (

                !audioContext ||

                audioContext.state === 'closed'

            ) {

                audioContext = new Audio();
            }

            await audioContext.resume();

            soundEnabled =

                audioContext.state === 'running';

            soundButton.textContent =

                soundEnabled

                    ? '🔊 Sound on'

                    : '🔇 Enable sound';

            soundButton.setAttribute(

                'aria-pressed',

                String(soundEnabled)
            );

            /* PLAY TEST NOTIFICATION */

            if (soundEnabled) {

                playReadySound();
            }

        } catch (e) {

            soundEnabled = false;

            soundButton.textContent =

                '🔇 Retry sound';

            soundButton.setAttribute(

                'aria-pressed',

                'false'
            );

            console.warn(

                'Unable to enable audio:',

                e.message
            );

        } finally {

            soundButton.disabled = false;
        }
    }
);

/* =========================================
   FULLSCREEN MODE
========================================= */

const fullscreenButton =

    $('fullscreen-toggle');

fullscreenButton.addEventListener(

    'click',

    async () => {

        try {

            if (!document.fullscreenElement) {

                await document.documentElement

                    .requestFullscreen();

            } else {

                await document.exitFullscreen();
            }

        } catch (e) {

            fullscreenButton.textContent =

                'Use F11 for fullscreen';

            console.warn(

                'Fullscreen unavailable:',

                e.message
            );
        }
    }
);

/* UPDATE FULLSCREEN BUTTON LABEL */

document.addEventListener(

    'fullscreenchange',

    () => {

        fullscreenButton.textContent =

            document.fullscreenElement

                ? '⛶ Exit fullscreen'

                : '⛶ Fullscreen';

        fullscreenButton.setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
    }
);

/* =========================================
   READY ORDER ANNOUNCEMENT
========================================= */

function announceReady(numbers) {

    if (!numbers.length) return;

    announcedOrders = numbers.slice();

    const text =

        numbers.length === 1

            ? `Order ${numbers[0]} is ready!`

            : `Orders ${numbers.join(', ')} are ready!`;

    $('announcement-text').textContent = text;

    $('ready-announcement').hidden = false;

    /* PLAY READY ORDER CHIME */

    playReadySound();

    /* RESET ANNOUNCEMENT TIMER */

    clearTimeout(announcementTimer);

    announcementTimer = setTimeout(

        () => {

            hideAnnouncement();

        },

        ANNOUNCEMENT_DURATION
    );
}

/* HIDE OUTDATED ANNOUNCEMENT */

function hideAnnouncement() {

    announcedOrders = [];

    clearTimeout(announcementTimer);

    $('ready-announcement').hidden = true;
}

/* =========================================
   EMPTY COLUMN MESSAGES
========================================= */

const emptyMessages = {

    PAYMENT:

        'No orders awaiting payment',

    PREPARING:

        'No orders being prepared',

    READY:

        'No orders ready for pickup'
};

/* =========================================
   DISPLAY ORDER NUMBERS
========================================= */

function renderColumn(
    column,
    orders,
    newlyReady
) {

    const container = $(column);

    const count = $(

        column.toLowerCase() + '-count'
    );

    /* UPDATE ORDER COUNTER */

    count.textContent =

        orders.length +

        (
            orders.length === 1

                ? ' order'

                : ' orders'
        );

    /* DETECT WHETHER THE COLUMN CHANGED */

    const signature = JSON.stringify(

        orders.map(

            order => order.order_no
        )
    );

    /*
       If the order numbers are unchanged,
       do not redraw the column.

       This prevents repeated animations
       and unnecessary screen updates.
    */

    if (

        previousColumns.get(column) ===

        signature

    ) {

        return;
    }

    const fragment =

        document.createDocumentFragment();

    /* DISPLAY EMPTY COLUMN */

    if (!orders.length) {

        const message =

            document.createElement('p');

        message.className = 'empty';

        message.textContent =

            emptyMessages[column];

        fragment.append(message);

    } else {

        /* DISPLAY ALL PUBLIC ORDER NUMBERS */

        for (const order of orders) {

            const number =

                document.createElement('div');

            number.className = 'tvnum';

            number.textContent =

                order.order_no;

            /* ANIMATE NEW READY ORDERS */

            if (

                column === 'READY' &&

                newlyReady.has(order.order_no)

            ) {

                number.classList.add(

                    'newly-ready'
                );
            }

            fragment.append(number);
        }
    }

    /* REPLACE COLUMN ONLY AFTER RENDERING */

    container.replaceChildren(fragment);

    previousColumns.set(

        column,

        signature
    );
}

/* =========================================
   RETRIEVE CURRENT ORDERS FROM BACKEND
========================================= */

async function refresh() {

    /* PREVENT OVERLAPPING REQUESTS */

    if (refreshing) return;

    refreshing = true;

    try {

        const response = await api(

            '/display/orders'
        );

        const data = response.data;

        /* VALIDATE API RESPONSE */

        if (

            !Array.isArray(data) ||

            data.some(order =>

                !order ||

                typeof order.order_no !== 'string' ||

                !columns.includes(order.column)
            )

        ) {

            throw Error(

                'Invalid order display response'
            );
        }

        /* =================================
           DETECT READY ORDERS
        ================================= */

        const currentReady = new Set(

            data

                .filter(

                    order =>

                        order.column === 'READY'
                )

                .map(

                    order =>

                        order.order_no
                )
        );

        /*
           Do not announce existing ready
           orders when the display first opens.

           Announce only orders that become
           ready after the first successful
           update.
        */

        const newlyReady = initialized

            ? [...currentReady].filter(

                number =>

                    !previousReady.has(number)
            )

            : [];

        const newlyReadySet =

            new Set(newlyReady);

        /* =================================
           UPDATE ALL THREE STATUS COLUMNS
        ================================= */

        for (const column of columns) {

            const orders = data

                .filter(

                    order =>

                        order.column === column
                )

                .sort(

                    (a, b) =>

                        a.order_no.localeCompare(

                            b.order_no,

                            'en',

                            { numeric: true }
                        )
                );

            renderColumn(

                column,

                orders,

                newlyReadySet
            );
        }

        /* ANNOUNCE NEWLY READY ORDERS */

        if (newlyReady.length) {

            announceReady(newlyReady);

        } else if (announcedOrders.length) {
            announcedOrders = announcedOrders.filter(no => currentReady.has(no));
            if (!announcedOrders.length) {
                hideAnnouncement();
            } else {
                $('announcement-text').textContent = announcedOrders.length === 1
                    ? `Order ${announcedOrders[0]} is ready!`
                    : `Orders ${announcedOrders.join(', ')} are ready!`;
            }
        }

        /* SAVE CURRENT ORDER STATES */

        previousReady = currentReady;

        initialized = true;

        /* CONNECTION SUCCESSFUL */

        setConnection(

            'live',

            'Live order updates'
        );

        updateLastConnected();

    } catch (e) {

        /*
           Keep the existing queue visible
           instead of clearing the screen
           when the network connection fails.
        */

        hideAnnouncement();

        setConnection(

            'offline',

            initialized

                ? 'Connection interrupted — showing last available orders'

                : 'Unable to connect — retrying automatically'
        );

        console.warn(

            'Order display connection failed:',

            e.message
        );

    } finally {

        refreshing = false;
    }
}

/* =========================================
   AUTOMATIC ORDER REFRESH
========================================= */

async function startPolling() {

    try {

        await refresh();

    } finally {

        /*
           Wait three seconds after each
           completed request before sending
           another request.

           This prevents overlapping polls.
        */

        setTimeout(

            startPolling,

            REFRESH_INTERVAL
        );
    }
}

/* =========================================
   START CUSTOMER ORDER DISPLAY
========================================= */

startPolling();