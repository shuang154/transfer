document.addEventListener('DOMContentLoaded', () => {
    // --- 新增：定义基础路径 ---
    const BASE_PATH = '/transfer';

    const authContainer = document.getElementById('auth-container');
    const mainContainer = document.getElementById('main-container');

    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    
    let ws;
    let textHistory = [];
    let fileHistory = [];
    let currentTextIndex = 0;
    let currentFileIndex = 0;

    checkLoginStatus();

    // --- 事件绑定 ---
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

    //document.getElementById('copy-btn').addEventListener('click', () => navigator.clipboard.writeText(textInput.value));//需要https
    document.getElementById('copy-btn').addEventListener('click', () => {
        // 选中输入框的文本
        textInput.select();
        textInput.setSelectionRange(0, 99999); // 兼容移动端
    
        try {
            // 执行复制命令
            const successful = document.execCommand('copy');
            const msg = successful ? '成功' : '失败';
            console.log('复制文本: ' + msg);
        } catch (err) {
            console.error('无法复制: ', err);
        }
    
        // 取消选中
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
    document.getElementById('download-btn').addEventListener('click', handleDownload);


    // --- 函数定义 ---

    async function checkLoginStatus() {
        try {
            // --- 修改：加上 BASE_PATH ---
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
        
        // --- 修改：加上 BASE_PATH ---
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

        // --- 修改：加上 BASE_PATH ---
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
        // --- 修改：加上 BASE_PATH ---
        await fetch(`${BASE_PATH}/api/logout`, { method: 'POST' });
        if (ws) ws.close();
        showAuthPanel();
        window.location.reload();
    }

    function showAuthPanel() {
        authContainer.style.display = 'block';
        mainContainer.style.display = 'none';
    }

    function showMainPanel(userData) {
        authContainer.style.display = 'none';
        mainContainer.style.display = 'block';
        document.getElementById('username-display').textContent = `欢迎, ${userData.username}`;
        
        textInput.value = userData.last_text || '';
        
        const fileDisplay = document.getElementById('file-display');
        const downloadBtn = document.getElementById('download-btn');
        if(userData.last_file){
            fileDisplay.textContent = userData.last_file;
            downloadBtn.disabled = false;
            downloadBtn.dataset.fileId = userData.last_file_id;
        } else {
            fileDisplay.textContent = '点击上传按钮选择文件';
            downloadBtn.disabled = true;
        }
    }

    async function fetchHistory() {
        // --- 修改：加上 BASE_PATH ---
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
        // --- 修改：加上 BASE_PATH ---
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
                const fileDisplay = document.getElementById('file-display');
                const downloadBtn = document.getElementById('download-btn');
                fileDisplay.textContent = msg.filename;
                downloadBtn.disabled = false;
                downloadBtn.dataset.fileId = msg.id;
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
            // --- 修改：加上 BASE_PATH ---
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
            const fileDisplay = document.getElementById('file-display');
            const downloadBtn = document.getElementById('download-btn');
            if (file) {
                fileDisplay.textContent = file.OriginalFilename;
                downloadBtn.disabled = false;
                downloadBtn.dataset.fileId = file.ID;
            }
        }
        updateHistoryButtons();
    }
    
    function updateHistoryButtons() {
        document.getElementById('text-prev-btn').disabled = currentTextIndex >= textHistory.length - 1;
        document.getElementById('text-next-btn').disabled = currentTextIndex <= 0;
        document.getElementById('file-prev-btn').disabled = currentFileIndex >= fileHistory.length - 1;
        document.getElementById('file-next-btn').disabled = currentFileIndex <= 0;
    }

    function handleDownload() {
        const fileId = document.getElementById('download-btn').dataset.fileId;
        if (fileId) {
            // --- 修改：加上 BASE_PATH ---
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
