/*
Realtime Extension with Automatic Fallback
============================
This extension adds support for real-time updates with automatic fallback
across WebSocket, Server-Sent Events (SSE), and long-polling protocols.
See /www/extensions/realtime.md for usage instructions.
*/

(function () {

    if (htmx.version && !htmx.version.startsWith("1.")) {
        console.warn("WARNING: You are using an htmx 1 extension with htmx " + htmx.version +
            ". It is recommended that you move to the version of this extension found on https://htmx.org/extensions");
    }

    /** @type {import("../htmx").HtmxInternalApi} */
    var api;

    // Supported protocols in order of preference
    var PROTOCOLS = ['ws', 'sse', 'long-poll'];
    
    // Default configuration
    var CONFIG = {
        // Reconnect delay strategy: 'full-jitter' or function(retryCount) { return delayMs; }
        reconnectDelay: 'full-jitter',
        // Maximum retry count before giving up
        maxRetries: 7,
        // Long-polling interval in milliseconds
        longPollInterval: 5000,
        // Heartbeat interval in milliseconds (for WebSocket and SSE)
        heartbeatInterval: 30000,
        // Heartbeat message
        heartbeatMessage: 'ping',
        // Enable connection status indicators
        showStatusIndicators: true,
        // CSS classes for connection status
        statusClasses: {
            connecting: 'htmx-realtime-connecting',
            connected: 'htmx-realtime-connected',
            disconnected: 'htmx-realtime-disconnected',
            reconnecting: 'htmx-realtime-reconnecting'
        }
    };

    htmx.defineExtension("realtime", {

        /**
         * init is called once, when this extension is first registered.
         * @param {import("../htmx").HtmxInternalApi} apiRef
         */
        init: function (apiRef) {
            // Store reference to internal API
            api = apiRef;
            
            // Merge default config with user config
            mergeConfig();
            
            // Add status indicator styles
            if (CONFIG.showStatusIndicators) {
                insertStatusIndicatorStyles();
            }
        },

        /**
         * onEvent handles all events passed to this extension.
         *
         * @param {string} name
         * @param {Event} evt
         */
        onEvent: function (name, evt) {
            var parent = evt.target || evt.detail.elt;

            switch (name) {
                // Try to close connections when elements are removed
                case "htmx:beforeCleanupElement":
                    var internalData = api.getInternalData(parent);
                    if (internalData.realtimeConnection) {
                        internalData.realtimeConnection.close();
                    }
                    return;

                // Try to create realtime connections when elements are processed
                case "htmx:afterProcessNode":
                    forEach(queryAttributeOnThisOrChildren(parent, "realtime-connect"), function (child) {
                        ensureRealtimeConnection(child);
                    });
                    break;
            }
        }
    });

    //= ===================================================================
    // Configuration Functions
    //= ===================================================================

    function mergeConfig() {
        if (htmx.config.realtime) {
            Object.assign(CONFIG, htmx.config.realtime);
        }
    }

    function insertStatusIndicatorStyles() {
        var nonceAttribute = htmx.config.inlineStyleNonce ? ` nonce="${htmx.config.inlineStyleNonce}"` : '';
        var statusClasses = CONFIG.statusClasses;
        getDocument().head.insertAdjacentHTML('beforeend',
            `<style${nonceAttribute}>` +
            `.${statusClasses.connecting} { opacity: 0.7; }` +
            `.${statusClasses.connected} { opacity: 1.0; }` +
            `.${statusClasses.disconnected} { opacity: 0.3; }` +
            `.${statusClasses.reconnecting} { opacity: 0.5; }` +
            `</style>`
        );
    }

    //= ===================================================================
    // Connection Management Functions
    //= ===================================================================

    function ensureRealtimeConnection(elt) {
        // If the element no longer exists, do not connect
        if (!api.bodyContains(elt)) {
            return;
        }

        // Get connection URL and options
        var url = api.getAttributeValue(elt, "realtime-connect");
        if (!url) {
            return;
        }

        // Determine supported protocols for this element
        var supportedProtocols = getSupportedProtocols(elt);

        // Try to create connection with the highest priority protocol
        for (var i = 0; i < supportedProtocols.length; i++) {
            var protocol = supportedProtocols[i];
            try {
                var connection = createConnection(protocol, url, elt);
                if (connection) {
                    // Store connection in element's internal data
                    api.getInternalData(elt).realtimeConnection = connection;
                    // Set initial status
                    updateConnectionStatus(elt, 'connecting');
                    return;
                }
            } catch (e) {
                console.warn(`Failed to connect with ${protocol}:`, e);
            }
        }

        console.error('No supported realtime protocols available for element:', elt);
    }

    function getSupportedProtocols(elt) {
        // Get protocols from attribute or use default
        var protocolsAttr = api.getAttributeValue(elt, "realtime-protocols");
        var protocols = protocolsAttr ? protocolsAttr.split(',') : PROTOCOLS;
        
        // Filter protocols based on browser support
        return protocols.filter(protocol => isProtocolSupported(protocol));
    }

    function isProtocolSupported(protocol) {
        switch (protocol.toLowerCase()) {
            case 'ws':
                return typeof WebSocket !== 'undefined';
            case 'sse':
                return typeof EventSource !== 'undefined';
            case 'long-poll':
                return true; // Always supported
            default:
                return false;
        }
    }

    function createConnection(protocol, url, elt) {
        switch (protocol.toLowerCase()) {
            case 'ws':
                return createWebSocketConnection(url, elt);
            case 'sse':
                return createSSEConnection(url, elt);
            case 'long-poll':
                return createLongPollConnection(url, elt);
            default:
                throw new Error(`Unsupported protocol: ${protocol}`);
        }
    }

    //= ===================================================================
    // Protocol-specific Connection Functions
    //= ===================================================================

    function createWebSocketConnection(url, elt) {
        // Normalize URL (add ws:// or wss:// if missing)
        var wsUrl = normalizeWebSocketUrl(url);
        
        var connection = {
            protocol: 'ws',
            url: wsUrl,
            elt: elt,
            socket: null,
            retryCount: 0,
            heartbeatIntervalId: null,
            messageQueue: [],
            status: 'connecting',
            
            connect: function() {
                this.socket = new WebSocket(wsUrl, { withCredentials: true });
                
                this.socket.onopen = (e) => {
                    this.retryCount = 0;
                    this.status = 'connected';
                    updateConnectionStatus(this.elt, this.status);
                    api.triggerEvent(this.elt, 'htmx:realtimeOpen', { connection: this, event: e });
                    this.handleQueuedMessages();
                    this.startHeartbeat();
                };
                
                this.socket.onmessage = (e) => {
                    if (e.data === CONFIG.heartbeatMessage) {
                        return; // Ignore heartbeat messages
                    }
                    processMessage(this, e.data);
                };
                
                this.socket.onerror = (e) => {
                    this.status = 'disconnected';
                    updateConnectionStatus(this.elt, this.status);
                    api.triggerErrorEvent(this.elt, 'htmx:realtimeError', { connection: this, error: e });
                };
                
                this.socket.onclose = (e) => {
                    this.status = 'disconnected';
                    updateConnectionStatus(this.elt, this.status);
                    this.stopHeartbeat();
                    api.triggerEvent(this.elt, 'htmx:realtimeClose', { connection: this, event: e });
                    
                    // Try to reconnect if needed
                    if (this.retryCount < CONFIG.maxRetries) {
                        this.reconnect();
                    }
                };
            },
            
            send: function(message, sendElt) {
                if (this.status !== 'connected') {
                    this.messageQueue.push({ message, sendElt });
                    return;
                }
                
                if (!sendElt || api.triggerEvent(sendElt, 'htmx:realtimeBeforeSend', { 
                    message: message, 
                    connection: this 
                })) {
                    this.socket.send(message);
                    sendElt && api.triggerEvent(sendElt, 'htmx:realtimeAfterSend', {
                        message: message,
                        connection: this
                    });
                }
            },
            
            handleQueuedMessages: function() {
                while (this.messageQueue.length > 0 && this.status === 'connected') {
                    var queued = this.messageQueue.shift();
                    this.send(queued.message, queued.sendElt);
                }
            },
            
            startHeartbeat: function() {
                if (CONFIG.heartbeatInterval > 0) {
                    this.heartbeatIntervalId = setInterval(() => {
                        this.send(CONFIG.heartbeatMessage);
                    }, CONFIG.heartbeatInterval);
                }
            },
            
            stopHeartbeat: function() {
                if (this.heartbeatIntervalId) {
                    clearInterval(this.heartbeatIntervalId);
                    this.heartbeatIntervalId = null;
                }
            },
            
            reconnect: function() {
                this.status = 'reconnecting';
                updateConnectionStatus(this.elt, this.status);
                this.retryCount++;
                
                var delay = getReconnectDelay(this.retryCount);
                setTimeout(() => {
                    this.connect();
                }, delay);
            },
            
            close: function() {
                this.status = 'disconnected';
                updateConnectionStatus(this.elt, this.status);
                this.stopHeartbeat();
                this.socket.close();
            }
        };
        
        // Start connection
        connection.connect();
        return connection;
    }

    function createSSEConnection(url, elt) {
        var connection = {
            protocol: 'sse',
            url: url,
            elt: elt,
            source: null,
            retryCount: 0,
            status: 'connecting',
            
            connect: function() {
                this.source = new EventSource(url, { withCredentials: true });
                
                this.source.onopen = (e) => {
                    this.retryCount = 0;
                    this.status = 'connected';
                    updateConnectionStatus(this.elt, this.status);
                    api.triggerEvent(this.elt, 'htmx:realtimeOpen', { connection: this, event: e });
                };
                
                this.source.onmessage = (e) => {
                    processMessage(this, e.data);
                };
                
                this.source.onerror = (e) => {
                    this.status = 'disconnected';
                    updateConnectionStatus(this.elt, this.status);
                    api.triggerErrorEvent(this.elt, 'htmx:realtimeError', { connection: this, error: e });
                    
                    if (this.source.readyState === EventSource.CLOSED && this.retryCount < CONFIG.maxRetries) {
                        this.reconnect();
                    }
                };
            },
            
            // SSE doesn't support sending messages from client to server
            send: function(message, sendElt) {
                console.warn('SSE protocol does not support client-to-server messages');
            },
            
            reconnect: function() {
                this.status = 'reconnecting';
                updateConnectionStatus(this.elt, this.status);
                this.retryCount++;
                
                var delay = getReconnectDelay(this.retryCount);
                setTimeout(() => {
                    this.connect();
                }, delay);
            },
            
            close: function() {
                this.status = 'disconnected';
                updateConnectionStatus(this.elt, this.status);
                this.source.close();
            }
        };
        
        // Start connection
        connection.connect();
        return connection;
    }

    function createLongPollConnection(url, elt) {
        var connection = {
            protocol: 'long-poll',
            url: url,
            elt: elt,
            xhr: null,
            pollIntervalId: null,
            retryCount: 0,
            status: 'connecting',
            
            connect: function() {
                this.status = 'connecting';
                updateConnectionStatus(this.elt, this.status);
                
                this.xhr = new XMLHttpRequest();
                this.xhr.open('GET', this.url, true);
                this.xhr.withCredentials = true;
                
                this.xhr.onload = (e) => {
                    if (this.xhr.status >= 200 && this.xhr.status < 300) {
                        this.retryCount = 0;
                        this.status = 'connected';
                        updateConnectionStatus(this.elt, this.status);
                        processMessage(this, this.xhr.responseText);
                    } else {
                        this.status = 'disconnected';
                        updateConnectionStatus(this.elt, this.status);
                        api.triggerErrorEvent(this.elt, 'htmx:realtimeError', { 
                            connection: this, 
                            error: new Error(`Long-poll request failed with status ${this.xhr.status}`) 
                        });
                    }
                    
                    // Schedule next poll
                    this.scheduleNextPoll();
                };
                
                this.xhr.onerror = (e) => {
                    this.status = 'disconnected';
                    updateConnectionStatus(this.elt, this.status);
                    api.triggerErrorEvent(this.elt, 'htmx:realtimeError', { connection: this, error: e });
                    
                    // Schedule next poll with backoff
                    this.retryCount++;
                    this.scheduleNextPoll();
                };
                
                this.xhr.onabort = (e) => {
                    this.status = 'disconnected';
                    updateConnectionStatus(this.elt, this.status);
                };
                
                // Send request
                this.xhr.send();
            },
            
            send: function(message, sendElt) {
                // For long-polling, send messages via POST
                var xhr = new XMLHttpRequest();
                xhr.open('POST', this.url, true);
                xhr.withCredentials = true;
                xhr.setRequestHeader('Content-Type', 'application/json');
                
                if (sendElt && !api.triggerEvent(sendElt, 'htmx:realtimeBeforeSend', { 
                    message: message, 
                    connection: this 
                })) {
                    return;
                }
                
                xhr.send(JSON.stringify(message));
                
                xhr.onload = () => {
                    if (sendElt) {
                        api.triggerEvent(sendElt, 'htmx:realtimeAfterSend', {
                            message: message,
                            connection: this
                        });
                    }
                };
            },
            
            scheduleNextPoll: function() {
                var delay = this.retryCount > 0 ? getReconnectDelay(this.retryCount) : CONFIG.longPollInterval;
                this.pollIntervalId = setTimeout(() => {
                    if (this.status !== 'disconnected') {
                        this.connect();
                    }
                }, delay);
            },
            
            close: function() {
                this.status = 'disconnected';
                updateConnectionStatus(this.elt, this.status);
                
                if (this.xhr) {
                    this.xhr.abort();
                }
                
                if (this.pollIntervalId) {
                    clearTimeout(this.pollIntervalId);
                }
            }
        };
        
        // Start connection
        connection.connect();
        return connection;
    }

    //= ===================================================================
    // Helper Functions
    //= ===================================================================

    function normalizeWebSocketUrl(url) {
        // If URL is relative, add appropriate protocol
        if (url.indexOf('/') === 0) {
            var base = location.hostname + (location.port ? ':' + location.port : '');
            if (location.protocol === 'https:') {
                return 'wss://' + base + url;
            } else {
                return 'ws://' + base + url;
            }
        }
        return url;
    }

    function getReconnectDelay(retryCount) {
        if (typeof CONFIG.reconnectDelay === 'function') {
            return CONFIG.reconnectDelay(retryCount);
        }
        
        // Full Jitter strategy
        var baseDelay = 1000;
        var maxDelay = 30000;
        var delay = baseDelay * Math.pow(2, retryCount);
        delay = Math.min(delay, maxDelay);
        delay = Math.random() * delay;
        return delay;
    }

    function updateConnectionStatus(elt, status) {
        if (!CONFIG.showStatusIndicators) {
            return;
        }
        
        var statusClasses = CONFIG.statusClasses;
        
        // Remove all status classes
        for (var cls in statusClasses) {
            elt.classList.remove(statusClasses[cls]);
        }
        
        // Add current status class
        if (statusClasses[status]) {
            elt.classList.add(statusClasses[status]);
        }
        
        // Update aria-live attribute for accessibility
        elt.setAttribute('aria-live', 'polite');
        elt.setAttribute('aria-label', `Realtime connection: ${status}`);
    }

    function processMessage(connection, data) {
        var elt = connection.elt;
        
        // Trigger before message event
        if (!api.triggerEvent(elt, 'htmx:realtimeBeforeMessage', {
            message: data,
            connection: connection
        })) {
            return;
        }
        
        // Transform response with extensions
        api.withExtensions(elt, function (extension) {
            data = extension.transformResponse(data, null, elt);
        });
        
        // Process message (similar to SSE extension)
        var fragment = api.makeFragment(data);
        if (fragment.children.length) {
            var children = Array.from(fragment.children);
            var settleInfo = api.makeSettleInfo(elt);
            
            for (var i = 0; i < children.length; i++) {
                api.oobSwap(api.getAttributeValue(children[i], 'hx-swap-oob') || 'true', children[i], settleInfo);
            }
            
            api.settleImmediately(settleInfo.tasks);
        }
        
        // Trigger after message event
        api.triggerEvent(elt, 'htmx:realtimeAfterMessage', {
            message: data,
            connection: connection
        });
    }

    function queryAttributeOnThisOrChildren(elt, attributeName) {
        var result = [];
        if (api.hasAttribute(elt, attributeName)) {
            result.push(elt);
        }
        var children = elt.querySelectorAll('[' + attributeName + '], [data-' + attributeName + ']');
        forEach(children, function (child) {
            result.push(child);
        });
        return result;
    }

    function forEach(arr, func) {
        if (arr) {
            for (var i = 0; i < arr.length; i++) {
                func(arr[i]);
            }
        }
    }

    function getDocument() {
        return document;
    }

})();
