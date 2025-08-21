document.addEventListener('DOMContentLoaded', () => {
    const BASE_PATH = '/transfer';

    const authContainer = document.getElementById('auth-container');
    const mainContainer = document.getElementById('main-container');

    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    const viewBtn = document.getElementById('view-btn');
    const downloadBtn = document.getElementById('download-btn');
    
    let ws;
    let textHistory = [];
    let fileHistory = [];
    let currentTextIndex = 0;
    let currentFileIndex = 0;

    checkLoginStatus();

    // --- 事件绑定 (这部分你已完成，保持不变) ---
    document.getElementById('show-register').addEventListener('click', (e) => {
        e.preventDefault();
        loginForm.style.display = 'none';
        registerForm.style.display = 'block';
    });

    document.getElementById('show-login').addEventListener('click', (e) => {
        e.preventDefault();
        registerForm.style.display = 'none';
        loginForm.style.display = 'block';
    });

    document.getElementById('register-btn').addEventListener('click', handleRegister);
    document.getElementById('login-btn').addEventListener('click', handleLogin);
    document.getElementById('logout-btn').addEventListener('click', handleLogout);

    const textInput = document.getElementById('text-input');
    textInput.addEventListener('input', debounce(handleTextInput, 300));

    document.getElementById('copy-btn').addEventListener('click', () => {
        textInput.select();
        textInput.setSelectionRange(0, 99999);
        try {
            document.execCommand('copy');
        } catch (err) {
            console.error('无法复制: ', err);
        }
        window.getSelection().removeAllRanges();
    });
    document.getElementById('clear-btn').addEventListener('click', () => {
        textInput.value = '';
        handleTextInput();
    });

    document.getElementById('file-upload-input').addEventListener('change', handleFileUpload);
    
    document.getElementById('text-prev-btn').addEventListener('click', () => navigateHistory('text', -1));
    document.getElementById('text-next-btn').addEventListener('click', () => navigateHistory('text', 1));
    document.getElementById('file-prev-btn').addEventListener('click', () => navigateHistory('file', -1));
    document.getElementById('file-next-btn').addEventListener('click', () => navigateHistory('file', 1));
    
    viewBtn.addEventListener('click', handleView);
    downloadBtn.addEventListener('click', handleDownload);


    // --- 函数定义 ---

    async function checkLoginStatus() {
        try {
            const response = await fetch(`${BASE_PATH}/api/user`);
            if (response.ok) {
                const data = await response.json();
                showMainPanel(data);
                await fetchHistory();
                connectWebSocket();
            } else {
                showAuthPanel();
            }
        } catch (error) {
            console.error('Error checking login status:', error);
            showAuthPanel();
        }
    }

    async function handleRegister() {
        const username = document.getElementById('register-username').value;
        const password = document.getElementById('register-password').value;
        if (!username || !password) return alert('用户名和密码不能为空');
        
        const response = await fetch(`${BASE_PATH}/api/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password }),
        });
        if (response.ok) {
            alert('注册成功！请登录。');
            document.getElementById('show-login').click();
        } else {
            alert('注册失败，用户名可能已被占用。');
        }
    }

    async function handleLogin() {
        const username = document.getElementById('login-username').value;
        const password = document.getElementById('login-password').value;
        if (!username || !password) return alert('用户名和密码不能为空');

        const response = await fetch(`${BASE_PATH}/api/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password }),
        });
        if (response.ok) {
            checkLoginStatus();
        } else {
            alert('登录失败，请检查用户名和密码。');
        }
    }

    async function handleLogout() {
        await fetch(`${BASE_PATH}/api/logout`, { method: 'POST' });
        if (ws) ws.close();
        showAuthPanel();
        window.location.reload();
    }

    function showAuthPanel() {
        authContainer.style.display = 'block';
        mainContainer.style.display = 'none';
    }

    function updateFileButtons(fileId, fileName) {
        const fileDisplay = document.getElementById('file-display');
        if (fileId && fileName) {
            fileDisplay.textContent = fileName;
            viewBtn.disabled = false;
            downloadBtn.disabled = false;
            viewBtn.dataset.fileId = fileId;
            downloadBtn.dataset.fileId = fileId;
        } else {
            fileDisplay.textContent = '点击上传按钮选择文件';
            viewBtn.disabled = true;
            downloadBtn.disabled = true;
        }
    }

    function showMainPanel(userData) {
        authContainer.style.display = 'none';
        mainContainer.style.display = 'block';
        document.getElementById('username-display').textContent = `欢迎, ${userData.username}`;
        
        textInput.value = userData.last_text || '';
        
        // --- 修改：用统一的函数来更新按钮状态 ---
        updateFileButtons(userData.last_file_id, userData.last_file);
    }

    async function fetchHistory() {
        const response = await fetch(`${BASE_PATH}/api/history`);
        const data = await response.json();
        textHistory = data.texts || [];
        fileHistory = data.files || [];
        currentTextIndex = 0;
        currentFileIndex = 0;
        updateHistoryButtons();
    }

    function connectWebSocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${protocol}//${window.location.host}${BASE_PATH}/ws`);

        ws.onopen = () => console.log('WebSocket connected');
        ws.onclose = () => console.log('WebSocket disconnected');
        ws.onerror = (error) => console.error('WebSocket error:', error);

        ws.onmessage = (event) => {
            const msg = JSON.parse(event.data);
            if (msg.type === 'text_update') {
                textInput.value = msg.content;
                textHistory.unshift({ Content: msg.content, CreatedAt: new Date().toISOString() });
                currentTextIndex = 0;
                updateHistoryButtons();
            } else if (msg.type === 'new_file') {
                // --- 修改：用统一的函数来更新按钮状态 ---
                updateFileButtons(msg.id, msg.filename);
                fileHistory.unshift({ OriginalFilename: msg.filename, ID: msg.id, CreatedAt: new Date().toISOString() });
                currentFileIndex = 0;
                updateHistoryButtons();
            }
        };
    }

    function handleTextInput() {
        if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'text_update', content: textInput.value }));
        }
    }

    async function handleFileUpload(event) {
        const file = event.target.files[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('file', file);

        try {
            const response = await fetch(`${BASE_PATH}/api/upload`, {
                method: 'POST',
                body: formData,
            });
            if (!response.ok) {
                alert('文件上传失败！');
            }
        } catch (error) {
            console.error('Upload error:', error);
            alert('文件上传失败！');
        }
    }
    
    function navigateHistory(type, direction) {
        if (type === 'text') {
            if (direction === -1 && currentTextIndex < textHistory.length - 1) {
                currentTextIndex++;
            } else if (direction === 1 && currentTextIndex > 0) {
                currentTextIndex--;
            }
            textInput.value = textHistory[currentTextIndex]?.Content || '';
        } else if (type === 'file') {
            if (direction === -1 && currentFileIndex < fileHistory.length - 1) {
                currentFileIndex++;
            } else if (direction === 1 && currentFileIndex > 0) {
                currentFileIndex--;
            }
            const file = fileHistory[currentFileIndex];
            // --- 修改：用统一的函数来更新按钮状态 ---
            updateFileButtons(file?.ID, file?.OriginalFilename);
        }
        updateHistoryButtons();
    }
    
    function updateHistoryButtons() {
        document.getElementById('text-prev-btn').disabled = currentTextIndex >= textHistory.length - 1;
        document.getElementById('text-next-btn').disabled = currentTextIndex <= 0;
        document.getElementById('file-prev-btn').disabled = currentFileIndex >= fileHistory.length - 1;
        document.getElementById('file-next-btn').disabled = currentFileIndex <= 0;
    }

    // --- 新增：处理查看按钮点击的函数 ---
    function handleView() {
        const fileId = viewBtn.dataset.fileId;
        if (fileId) {
            // 在新标签页中打开链接
            window.open(`${BASE_PATH}/view/${fileId}`, '_blank');
        }
    }

    function handleDownload() {
        const fileId = downloadBtn.dataset.fileId;
        if (fileId) {
            // 在当前页面触发下载
            window.location.href = `${BASE_PATH}/download/${fileId}`;
        }
    }

    function debounce(func, delay) {
        let timeout;
        return function(...args) {
            clearTimeout(timeout);
            timeout = setTimeout(() => func.apply(this, args), delay);
        };
    }
});
