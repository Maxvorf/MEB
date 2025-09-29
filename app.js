// MEB - Markdown Editor with Boundaries
// Основной JavaScript файл приложения

class MEBEditor {
    constructor() {
        this.editor = document.getElementById('editor');
        this.preview = document.getElementById('preview');
        this.settingsPanel = document.getElementById('settings-panel');

        // Настройки по умолчанию
        this.settings = {
            fontSize: 14,
            lineHeight: 1.5,
            theme: 'light',
            contentType: 'whatsapp' // Тип контента по умолчанию
        };

        // Лимиты символов для разных типов контента
        this.contentLimits = {
            sms: {
                title: 'SMS',
                limits: { body: 124 },
                description: 'Основной текст'
            },
            email: {
                title: 'Email',
                limits: {
                    subject: 35,
                    preheader: 70,
                    body: -1 // Без ограничений
                },
                description: 'Заголовок, прехедер и текст'
            },
            banner: {
                title: 'Баннер',
                limits: { body: 4 }, // 4 слова максимум
                description: 'Текст баннера (4 слова максимум)',
                isWords: true
            },
            push: {
                title: 'PUSH',
                limits: {
                    title: 20,
                    body: 80
                },
                description: 'Заголовок и текст'
            },
            popup: {
                title: 'Pop-up',
                limits: {
                    title: 30,
                    body: 70,
                    button: 20
                },
                description: 'Заголовок, тело и кнопка'
            },
            notification: {
                title: 'Notification',
                limits: {
                    title: 20,
                    body: 200,
                    button: 20
                },
                description: 'Заголовок, тело и кнопка'
            },
            loyalty: {
                title: 'Карта лояльности',
                limits: { body: 70 },
                description: 'Текст карты лояльности'
            },
            whatsapp: {
                title: 'WhatsApp/Telegram',
                limits: { body: -1 }, // Без ограничений
                description: 'Без лимитов'
            }
        };

        // Состояние
        this.currentMode = 'edit';
        this.isSettingsOpen = true;
        this.lastSaved = Date.now();
        this.virtualizationEnabled = false;
        this.chunkSize = 1000; // Размер чанка для виртуализации
        this.limitsUpdateTimeout = null; // Для дебаунса обновления лимитов
        this.contentFields = {}; // Объект для хранения полей контента

        this.init();
    }

    init() {
        this.loadSettings();
        this.loadDocument(); // Загружаем сохраненный документ

        // Ждем, пока DOM будет готов
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => {
                this.bindEvents();
                this.updateUI();
                this.generateContentFields(); // Генерируем поля контента после загрузки UI
                this.updatePreview();
                this.updateStats();
            });
        } else {
            this.bindEvents();
            this.updateUI();
            this.generateContentFields(); // Генерируем поля контента после загрузки UI
            setTimeout(() => {
                this.updatePreview();
                this.updateStats();
            }, 100); // Небольшая задержка для полной инициализации
        }

        // Автосохранение каждые 30 секунд (или чаще для больших документов)
        const saveInterval = this.getAllContentText().length > 10000 ? 15000 : 30000;
        setInterval(() => this.autoSave(), saveInterval);

        // Сохраняем при изменении полей контента
        this.setupContentFieldsAutoSave();
    }

    bindEvents() {
        // Редактор (оптимизированный для больших текстов)
        let updateTimeout;
        this.editor.addEventListener('input', () => {
            // Дебаунс для предотвращения чрезмерных обновлений
            clearTimeout(updateTimeout);
            updateTimeout = setTimeout(() => {
                try {
                    this.updatePreview();
                    this.updateStats();
                    this.handleLargeDocument();
                    this.markAsModified();
                } catch (error) {
                    console.error('Ошибка при обновлении:', error);
                }
            }, this.getAllContentText().length > 5000 ? 300 : 100); // Более долгий дебаунс для больших текстов
        });

        this.editor.addEventListener('keydown', (e) => this.handleKeyDown(e));

        // Панель инструментов
        document.getElementById('theme-toggle').addEventListener('click', () => this.toggleTheme());
        document.getElementById('settings-btn').addEventListener('click', () => this.toggleSettings());
        document.getElementById('preview-btn').addEventListener('click', () => this.togglePreview());
        document.getElementById('save-btn').addEventListener('click', () => this.saveDocument());
        document.getElementById('file-btn').addEventListener('click', () => this.showFileMenu());

        // Вкладки режимов
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => this.setMode(btn.dataset.mode));
        });

        // Настройки
        document.getElementById('content-type').addEventListener('change', (e) => this.updateContentType(e.target.value));
        document.getElementById('font-size').addEventListener('input', (e) => this.updateFontSize(e.target.value));
        document.getElementById('line-height').addEventListener('input', (e) => this.updateLineHeight(e.target.value));

        // Экспорт
        document.getElementById('export-markdown').addEventListener('click', () => this.exportAs('markdown'));
        document.getElementById('export-html').addEventListener('click', () => this.exportAs('html'));
        document.getElementById('export-txt').addEventListener('click', () => this.exportAs('txt'));
        document.getElementById('export-pdf').addEventListener('click', () => this.exportAs('pdf'));

        // Обработка загрузки файлов
        this.setupFileDrop();

        // Обработка изменения размера окна
        this.setupResizeHandler();
    }

    // Режимы отображения
    setMode(mode) {
        this.currentMode = mode;

        // Обновление активной вкладки
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mode === mode);
        });

        const editorPanel = document.getElementById('editor-panel');
        const previewPanel = document.getElementById('preview-panel');
        const wrapper = document.querySelector('.editor-wrapper');

        // Сброс классов и стилей
        wrapper.classList.remove('split-mode');
        editorPanel.style.display = '';
        previewPanel.style.display = '';
        editorPanel.style.maxHeight = '';
        previewPanel.style.maxHeight = '';
        editorPanel.style.flex = '';
        previewPanel.style.flex = '';
        editorPanel.style.minWidth = '';
        previewPanel.style.minWidth = '';
        editorPanel.style.maxWidth = '';
        previewPanel.style.maxWidth = '';

        switch (mode) {
            case 'edit':
                editorPanel.style.display = 'block';
                previewPanel.style.display = 'none';
                this.editor.focus();
                break;
            case 'preview':
                editorPanel.style.display = 'none';
                previewPanel.style.display = 'block';
                break;
            case 'split':
                editorPanel.style.display = 'block';
                previewPanel.style.display = 'block';
                wrapper.classList.add('split-mode');

                // Применяем адаптивное поведение сразу
                this.handleSplitModeResize();

                // Обновляем предпросмотр для разделенного режима
                this.updatePreview();
                break;
        }
    }

    // Тема оформления
    toggleTheme() {
        const themes = ['light', 'dark', 'contrast'];
        const currentIndex = themes.indexOf(this.settings.theme);
        this.settings.theme = themes[(currentIndex + 1) % themes.length];
        this.applyTheme();
        this.saveSettings();
    }

    applyTheme() {
        document.body.className = `theme-${this.settings.theme}`;
        document.getElementById('theme-toggle').textContent =
            this.settings.theme === 'light' ? '☀' :
            this.settings.theme === 'dark' ? '🌙' : '🔆';
    }

    // Панель настроек
    toggleSettings() {
        this.isSettingsOpen = !this.isSettingsOpen;
        this.settingsPanel.classList.toggle('collapsed', !this.isSettingsOpen);
        document.getElementById('settings-btn').textContent = this.isSettingsOpen ? '⚙' : '⚙';
    }

    // Обновление типа контента
    updateContentType(contentType) {
        // Очищаем все поля контента перед сменой типа
        this.clearAllContentFields();

        this.settings.contentType = contentType;
        this.generateContentFields();
        this.updateContentLimitsDisplay();
        this.updatePreview(); // Обновляем предпросмотр при смене типа контента
        this.updateStats(); // Обновляем статистику
        this.saveSettings();
    }

    updateFontSize(value) {
        this.settings.fontSize = parseInt(value);
        document.getElementById('font-size-value').textContent = value + 'px';
        this.updateEditorStyles();
        this.saveSettings();
    }

    updateContentLimitsDisplay() {
        const contentType = this.settings.contentType;
        const contentInfo = this.contentLimits[contentType];
        const descriptionEl = document.getElementById('content-description');
        const limitsEl = document.getElementById('content-limits');

        if (!descriptionEl || !limitsEl || !contentInfo) return;

        descriptionEl.textContent = contentInfo.description;

        let limitsHtml = '';
        for (const [key, limit] of Object.entries(contentInfo.limits)) {
            if (limit === -1) {
                limitsHtml += `${key}: без ограничений<br>`;
            } else if (contentInfo.isWords && key === 'body') {
                limitsHtml += `${key}: максимум ${limit} слов<br>`;
            } else {
                limitsHtml += `${key}: максимум ${limit} символов<br>`;
            }
        }

        limitsEl.innerHTML = limitsHtml;
    }

    // Очистка всех полей контента
    clearAllContentFields() {
        // Очищаем все существующие поля
        for (const [fieldKey, field] of Object.entries(this.contentFields)) {
            if (field) {
                field.textContent = '';
                field.classList.remove('over-limit');
                this.updateFieldCounter(fieldKey);
            }
        }

        // Очищаем localStorage для текущего типа контента
        const currentType = this.settings.contentType;
        if (currentType) {
            localStorage.removeItem(`meb-content-${currentType}`);
        }
    }

    // Генерация динамических полей контента
    generateContentFields() {
        const contentType = this.settings.contentType;
        const contentInfo = this.contentLimits[contentType];
        const contentFieldsContainer = document.getElementById('content-fields');

        if (!contentFieldsContainer) return;

        // Очищаем контейнер
        contentFieldsContainer.innerHTML = '';

        // Очищаем объект полей
        this.contentFields = {};

        // Генерируем поля для каждого типа контента
        for (const [fieldKey, limit] of Object.entries(contentInfo.limits)) {
            const fieldContainer = document.createElement('div');
            fieldContainer.className = 'content-field';

            const fieldHeader = document.createElement('div');
            fieldHeader.className = 'content-field-header';

            const fieldTitle = document.createElement('span');
            fieldTitle.textContent = this.getFieldDisplayName(fieldKey);

            const fieldCounter = document.createElement('span');
            fieldCounter.className = 'content-field-counter';
            fieldCounter.id = `${fieldKey}-counter`;

            fieldHeader.appendChild(fieldTitle);
            fieldHeader.appendChild(fieldCounter);

            const fieldEditor = document.createElement('div');
            fieldEditor.className = 'content-field-editor';
            fieldEditor.contentEditable = 'true';
            fieldEditor.id = `${fieldKey}-editor`;
            fieldEditor.dataset.fieldKey = fieldKey;
            fieldEditor.dataset.limit = limit;

            // Добавляем обработчик событий для поля
            fieldEditor.addEventListener('input', () => this.handleFieldInput(fieldKey));

            fieldContainer.appendChild(fieldHeader);
            fieldContainer.appendChild(fieldEditor);

            contentFieldsContainer.appendChild(fieldContainer);

            // Сохраняем ссылку на поле
            this.contentFields[fieldKey] = fieldEditor;
        }

        // Загружаем сохраненные значения для нового типа контента
        this.loadContentFields();
    }

    getFieldDisplayName(fieldKey) {
        const displayNames = {
            'subject': 'Заголовок',
            'preheader': 'Прехедер',
            'body': 'Текст',
            'title': 'Заголовок',
            'button': 'Кнопка'
        };
        return displayNames[fieldKey] || fieldKey.charAt(0).toUpperCase() + fieldKey.slice(1);
    }

    handleFieldInput(fieldKey) {
        const field = this.contentFields[fieldKey];
        if (field) {
            this.updateFieldCounter(fieldKey);
            this.updateStats();
            this.updatePreview(); // Обновляем предпросмотр при изменении полей
            this.markAsModified();
        }
    }

    updateFieldCounter(fieldKey) {
        const field = this.contentFields[fieldKey];
        const counter = document.getElementById(`${fieldKey}-counter`);

        if (!field || !counter) return;

        const text = field.textContent || '';
        const contentInfo = this.contentLimits[this.settings.contentType];
        const limit = contentInfo.limits[fieldKey];

        let count = 0;
        let isOverLimit = false;

        if (contentInfo.isWords && fieldKey === 'body') {
            count = text.trim() === '' ? 0 : text.trim().split(/\s+/).length;
            isOverLimit = limit > 0 && count > limit;
        } else {
            count = text.length;
            isOverLimit = limit > 0 && count > limit;
        }

        counter.textContent = `${count}/${limit > 0 ? limit : '∞'}`;
        counter.style.color = isOverLimit ? 'var(--overlimit-text)' : 'var(--text-secondary)';

        // Добавляем/удаляем класс для зачеркивания текста
        if (isOverLimit) {
            field.classList.add('over-limit');
        } else {
            field.classList.remove('over-limit');
        }
    }

    loadContentFields() {
        // Загружаем сохраненные значения полей из localStorage для текущего типа контента
        const currentType = this.settings.contentType;
        const savedContent = localStorage.getItem(`meb-content-${currentType}`);

        if (savedContent && this.contentFields) {
            try {
                const contentData = JSON.parse(savedContent);
                for (const [fieldKey, value] of Object.entries(contentData)) {
                    const field = this.contentFields[fieldKey];
                    if (field) {
                        field.textContent = value;
                        this.updateFieldCounter(fieldKey);
                    }
                }
            } catch (error) {
                console.error('Ошибка загрузки контента:', error);
            }
        }
    }

    saveContentFields() {
        const contentData = {};
        for (const [fieldKey, field] of Object.entries(this.contentFields)) {
            contentData[fieldKey] = field.textContent || '';
        }

        localStorage.setItem(`meb-content-${this.settings.contentType}`, JSON.stringify(contentData));
    }

    setupContentFieldsAutoSave() {
        // Автосохранение полей контента при изменении
        let contentSaveTimeout;
        for (const [fieldKey, field] of Object.entries(this.contentFields)) {
            field.addEventListener('input', () => {
                clearTimeout(contentSaveTimeout);
                contentSaveTimeout = setTimeout(() => {
                    this.saveContentFields();
                }, 2000); // Сохраняем через 2 секунды после последнего изменения
            });
        }
    }

    // Получение всего текста из всех полей контента
    getAllContentText() {
        const contentType = this.settings.contentType;
        const contentInfo = this.contentLimits[contentType];
        let allText = '';

        // Специальная обработка для разных типов контента
        if (contentType === 'email') {
            // Для email объединяем заголовок, прехедер и тело
            const subject = this.contentFields.subject?.textContent || '';
            const preheader = this.contentFields.preheader?.textContent || '';
            const body = this.contentFields.body?.textContent || '';

            if (subject.trim()) {
                allText += `# ${subject}\n\n`;
            }
            if (preheader.trim()) {
                allText += `${preheader}\n\n`;
            }
            if (body.trim()) {
                allText += body;
            }
        } else if (contentType === 'push') {
            // Для push объединяем заголовок и тело
            const title = this.contentFields.title?.textContent || '';
            const body = this.contentFields.body?.textContent || '';

            if (title.trim()) {
                allText += `## ${title}\n\n`;
            }
            if (body.trim()) {
                allText += body;
            }
        } else if (contentType === 'popup') {
            // Для popup объединяем заголовок, тело и кнопку
            const title = this.contentFields.title?.textContent || '';
            const body = this.contentFields.body?.textContent || '';
            const button = this.contentFields.button?.textContent || '';

            if (title.trim()) {
                allText += `# ${title}\n\n`;
            }
            if (body.trim()) {
                allText += `${body}\n\n`;
            }
            if (button.trim()) {
                allText += `**${button}**`;
            }
        } else if (contentType === 'notification') {
            // Для notification объединяем заголовок, тело и кнопку
            const title = this.contentFields.title?.textContent || '';
            const body = this.contentFields.body?.textContent || '';
            const button = this.contentFields.button?.textContent || '';

            if (title.trim()) {
                allText += `## ${title}\n\n`;
            }
            if (body.trim()) {
                allText += `${body}\n\n`;
            }
            if (button.trim()) {
                allText += `**${button}**`;
            }
        } else {
            // Для остальных типов контента просто объединяем все поля
            for (const [fieldKey, field] of Object.entries(this.contentFields)) {
                const text = field.textContent || '';
                if (text.trim()) {
                    if (allText) allText += '\n\n';
                    allText += text;
                }
            }
        }

        return allText;
    }

    updateLineHeight(value) {
        this.settings.lineHeight = parseFloat(value);
        document.getElementById('line-height-value').textContent = value;
        this.updateEditorStyles();
        this.saveSettings();
    }

    updateBoundaries() {
        const root = document.documentElement;
        root.style.setProperty('--page-width-chars', this.settings.pageWidth);
        root.style.setProperty('--page-height-lines', this.settings.pageHeight);
    }

    updateEditorStyles() {
        this.editor.style.fontSize = this.settings.fontSize + 'px';
        this.editor.style.lineHeight = this.settings.lineHeight;
        this.preview.style.fontSize = this.settings.fontSize + 'px';
        this.preview.style.lineHeight = this.settings.lineHeight;
    }


    // Статистика текста
    updateStats() {
        // Обновляем счетчики для всех полей
        this.updateAllFieldCounters();

        // Общая статистика (сумма всех полей)
        let totalChars = 0;
        let totalWords = 0;

        for (const [fieldKey, field] of Object.entries(this.contentFields)) {
            const text = field.textContent || '';
            totalChars += text.length;

            if (fieldKey === 'body' || !this.contentLimits[this.settings.contentType].isWords) {
                totalWords += text.trim() === '' ? 0 : text.trim().split(/\s+/).length;
            }
        }

        document.getElementById('char-count').textContent = `Символов: ${totalChars}`;
        document.getElementById('word-count').textContent = `Слов: ${totalWords}`;

        // Прогресс заполнения для основного лимита
        const contentInfo = this.contentLimits[this.settings.contentType];
        const mainLimit = this.getMainLimit(contentInfo);
        let progress = 0;

        if (mainLimit > 0) {
            if (contentInfo.isWords) {
                progress = Math.min(totalWords / mainLimit, 1) * 100;
            } else {
                progress = Math.min(totalChars / mainLimit, 1) * 100;
            }
        }

        document.getElementById('progress-fill').style.width = progress + '%';
        document.getElementById('progress-text').textContent = Math.round(progress) + '%';
    }

    updateAllFieldCounters() {
        for (const fieldKey of Object.keys(this.contentFields)) {
            this.updateFieldCounter(fieldKey);
        }
    }

    updateContentLimitsStats(chars, words) {
        // Этот метод больше не используется, так как лимиты показываются в полях
        // Но оставляем для совместимости
    }

    updateContentLimitsStatsDebounced(chars, words) {
        // Дебаунс для обновления лимитов контента
        clearTimeout(this.limitsUpdateTimeout);
        this.limitsUpdateTimeout = setTimeout(() => {
            this.updateContentLimitsStats(chars, words);
        }, 50); // Короткий дебаунс для лимитов
    }

    getMainLimit(contentInfo) {
        // Возвращаем основной лимит для расчета прогресса
        if (contentInfo.isWords && contentInfo.limits.body) {
            return contentInfo.limits.body;
        } else if (contentInfo.limits.body) {
            return contentInfo.limits.body;
        }
        return 0;
    }

    // Предпросмотр Markdown (оптимизированный для больших текстов)
    updatePreview() {
        try {
            const markdown = this.getAllContentText();
            const html = this.markdownToHtml(markdown);

            // Очищаем предпросмотр перед обновлением
            this.preview.innerHTML = '';

            // Добавляем контент
            if (html.trim()) {
                this.preview.innerHTML = html;
            } else {
                this.preview.innerHTML = '<p style="color: var(--text-secondary); font-style: italic;">Предпросмотр будет показан здесь...</p>';
            }

            // Добавляем индикатор размера для больших документов
            if (markdown.length > 10000) {
                this.addSizeIndicator();
            }
        } catch (error) {
            console.error('Ошибка обновления предпросмотра:', error);
            this.preview.innerHTML = '<p style="color: var(--overlimit-text);">Ошибка при обработке контента</p>';
        }
    }

    addSizeIndicator() {
        if (this.preview.querySelector('.size-indicator')) return;

        const indicator = document.createElement('div');
        indicator.className = 'size-indicator';
        indicator.innerHTML = `
            <div style="
                position: sticky;
                top: 0;
                background: var(--warning-color);
                color: white;
                padding: 8px 12px;
                margin: -20px -20px 20px -20px;
                border-radius: 4px;
                font-size: 12px;
                text-align: center;
                font-weight: 500;
            ">
                📄 Большой документ (${Math.round(this.editor.textContent.length / 1000)}K символов)
            </div>
        `;

        this.preview.insertBefore(indicator, this.preview.firstChild);
    }

    // Виртуализация для очень больших документов
    enableVirtualization() {
        if (this.editor.textContent.length > 50000) {
            this.virtualizationEnabled = true;
            this.editor.style.maxHeight = '60vh';
            this.editor.style.overflow = 'auto';

            // Добавляем индикатор виртуализации
            const virtualizationIndicator = document.createElement('div');
            virtualizationIndicator.className = 'virtualization-indicator';
            virtualizationIndicator.innerHTML = `
                <div style="
                    position: sticky;
                    top: 0;
                    background: var(--accent-color);
                    color: white;
                    padding: 6px 10px;
                    margin: 0 -20px 10px -20px;
                    border-radius: 0 0 4px 4px;
                    font-size: 11px;
                    text-align: center;
                    font-weight: 500;
                ">
                    ⚡ Режим виртуализации активен
                </div>
            `;

            if (!this.editor.querySelector('.virtualization-indicator')) {
                this.editor.insertBefore(virtualizationIndicator, this.editor.firstChild);
            }
        }
    }

    disableVirtualization() {
        this.virtualizationEnabled = false;
        this.editor.style.maxHeight = '';
        this.editor.style.overflow = '';

        const indicator = this.editor.querySelector('.virtualization-indicator');
        if (indicator) {
            indicator.remove();
        }
    }

    // Оптимизированная обработка больших текстов
    handleLargeDocument() {
        const textLength = this.getAllContentText().length;

        if (textLength > 50000 && !this.virtualizationEnabled) {
            this.enableVirtualization();
        } else if (textLength < 30000 && this.virtualizationEnabled) {
            this.disableVirtualization();
        }
    }

    markdownToHtml(markdown) {
        let html = markdown;

        // Экранируем HTML
        html = html.replace(/&/g, '&amp;')
                   .replace(/</g, '&lt;')
                   .replace(/>/g, '&gt;');

        // Заголовки
        html = html.replace(/^### (.*$)/gim, '<h3>$1</h3>');
        html = html.replace(/^## (.*$)/gim, '<h2>$1</h2>');
        html = html.replace(/^# (.*$)/gim, '<h1>$1</h1>');

        // Жирный и курсив
        html = html.replace(/\*\*\*(.*?)\*\*\*/g, '<strong><em>$1</em></strong>');
        html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');

        // Блоки кода
        html = html.replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>');

        // Inline код
        html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

        // Цитаты
        html = html.replace(/^> (.*$)/gim, '<blockquote>$1</blockquote>');

        // Обработка списков (улучшенная версия)
        html = this.processLists(html);

        // Ссылки
        html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank">$1</a>');

        // Горизонтальные линии
        html = html.replace(/^---+$/gm, '<hr>');

        // Параграфы
        html = html.replace(/\n\n+/g, '</p><p>');
        html = html.replace(/\n/g, '<br>');

        // Оборачиваем в параграфы если нужно
        if (!html.startsWith('<')) {
            html = '<p>' + html + '</p>';
        }

        return html;
    }

    processLists(text) {
        const lines = text.split('\n');
        let result = [];
        let currentList = null;
        let listType = null;

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const ulMatch = line.match(/^(\s*)\* (.+)$/);
            const olMatch = line.match(/^(\s*)\d+\. (.+)$/);

            if (ulMatch) {
                const indent = ulMatch[1].length;
                const content = ulMatch[2];

                if (!currentList || listType !== 'ul' || indent !== currentList.indent) {
                    if (currentList) {
                        result.push(currentList.close);
                    }
                    currentList = { type: 'ul', indent: indent, close: '</ul>' };
                    listType = 'ul';
                    result.push('<ul>');
                }
                result.push(`<li>${content}</li>`);
            } else if (olMatch) {
                const indent = olMatch[1].length;
                const content = olMatch[2];

                if (!currentList || listType !== 'ol' || indent !== currentList.indent) {
                    if (currentList) {
                        result.push(currentList.close);
                    }
                    currentList = { type: 'ol', indent: indent, close: '</ol>' };
                    listType = 'ol';
                    result.push('<ol>');
                }
                result.push(`<li>${content}</li>`);
            } else {
                if (currentList) {
                    result.push(currentList.close);
                    currentList = null;
                    listType = null;
                }
                result.push(line);
            }
        }

        if (currentList) {
            result.push(currentList.close);
        }

        return result.join('\n');
    }

    // Сохранение и загрузка
    saveDocument() {
        // Сохраняем поля контента
        this.saveContentFields();

        // Сохраняем настройки
        const data = {
            settings: this.settings,
            timestamp: Date.now()
        };

        localStorage.setItem('meb-document', JSON.stringify(data));
        this.lastSaved = Date.now();
        this.updateSaveStatus('Сохранено');
    }

    // Сохранение контента полей при изменении
    saveContentFields() {
        const contentData = {};
        for (const [fieldKey, field] of Object.entries(this.contentFields)) {
            contentData[fieldKey] = field.textContent || '';
        }

        localStorage.setItem(`meb-content-${this.settings.contentType}`, JSON.stringify(contentData));
    }

    autoSave() {
        if (Date.now() - this.lastSaved > 30000) { // 30 секунд
            this.saveDocument();
        }
    }

    markAsModified() {
        this.updateSaveStatus('Несохранено', 'saving');
        // Автосохранение для больших документов
        if (this.getAllContentText().length > 1000) {
            setTimeout(() => this.saveDocument(), 5000); // Сохраняем через 5 секунд
        }
    }

    updateSaveStatus(text, className = 'saved') {
        const statusEl = document.getElementById('save-status');
        statusEl.textContent = text;
        statusEl.className = className;
    }

    loadDocument() {
        const data = localStorage.getItem('meb-document');
        if (data) {
            const parsed = JSON.parse(data);
            if (parsed.settings) {
                this.settings = { ...this.settings, ...parsed.settings };
            }
            this.updateUI();
            // Поля контента загружаются в generateContentFields()
        }
    }

    saveSettings() {
        localStorage.setItem('meb-settings', JSON.stringify(this.settings));
    }

    loadSettings() {
        const data = localStorage.getItem('meb-settings');
        if (data) {
            this.settings = { ...this.settings, ...JSON.parse(data) };
        }
        this.applyTheme();
    }

    // Экспорт
    exportAs(format) {
        const content = this.editor.textContent;
        const filename = `document.${format}`;

        switch (format) {
            case 'markdown':
                this.downloadFile(content, filename, 'text/markdown');
                break;
            case 'html':
                const html = this.markdownToHtml(content);
                const fullHtml = `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>Document</title>
    <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; padding: 20px; }
        h1, h2, h3 { margin-top: 1.5em; margin-bottom: 0.5em; }
        code { background: #f4f4f4; padding: 2px 4px; border-radius: 3px; }
        pre { background: #f4f4f4; padding: 15px; border-radius: 5px; overflow-x: auto; }
        blockquote { border-left: 4px solid #ccc; padding-left: 15px; margin: 1em 0; }
    </style>
</head>
<body>
${html}
</body>
</html>`;
                this.downloadFile(fullHtml, `document.html`, 'text/html');
                break;
            case 'txt':
                this.downloadFile(content, filename, 'text/plain');
                break;
            case 'pdf':
                this.exportToPDF();
                break;
        }
    }

    downloadFile(content, filename, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    async exportToPDF() {
        try {
            const content = this.getAllContentText();
            const html = this.markdownToHtml(content);
            const filename = `document_${new Date().toISOString().slice(0, 10)}.pdf`;

            // Создаем временный элемент для конвертации
            const tempElement = document.createElement('div');
            tempElement.innerHTML = `
                <div style="
                    font-family: 'Segoe UI', Arial, sans-serif;
                    font-size: 14px;
                    line-height: 1.6;
                    padding: 40px;
                    max-width: 800px;
                    margin: 0 auto;
                ">
                    <h1 style="color: #333; margin-bottom: 20px; border-bottom: 2px solid #007bff; padding-bottom: 10px;">
                        MEB Editor Document
                    </h1>
                    ${html}
                    <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #ddd; color: #666; font-size: 12px;">
                        Создано в MEB Editor • ${new Date().toLocaleString('ru-RU')}
                    </div>
                </div>
            `;

            const options = {
                margin: 0.5,
                filename: filename,
                image: { type: 'jpeg', quality: 0.98 },
                html2canvas: {
                    scale: 2,
                    useCORS: true,
                    allowTaint: false
                },
                jsPDF: {
                    unit: 'in',
                    format: 'a4',
                    orientation: 'portrait'
                }
            };

            await html2pdf().set(options).from(tempElement).save();
            this.showNotification('PDF успешно экспортирован!', 'success');
        } catch (error) {
            console.error('Ошибка экспорта PDF:', error);
            alert('Ошибка при экспорте PDF. Проверьте консоль браузера.');
        }
    }

    showNotification(message, type = 'info') {
        // Создаем простое уведомление
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.textContent = message;
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 12px 20px;
            border-radius: 8px;
            color: white;
            font-weight: 500;
            z-index: 10000;
            animation: slideIn 0.3s ease-out;
            ${type === 'success' ? 'background: #28a745;' : 'background: #007bff;'}
        `;

        document.body.appendChild(notification);

        setTimeout(() => {
            notification.style.animation = 'slideOut 0.3s ease-in';
            setTimeout(() => {
                if (notification.parentNode) {
                    notification.parentNode.removeChild(notification);
                }
            }, 300);
        }, 3000);
    }

    // Импорт файлов
    setupFileDrop() {
        this.editor.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
        });

        this.editor.addEventListener('drop', (e) => {
            e.preventDefault();
            const files = e.dataTransfer.files;
            if (files.length > 0) {
                this.loadFile(files[0]);
            }
        });
    }

    loadFile(file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            this.editor.textContent = e.target.result;
            this.updatePreview();
            this.checkBoundaries();
            this.updateStats();
        };
        reader.readAsText(file);
    }

    showFileMenu() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.md,.txt,.markdown';
        input.onchange = (e) => {
            if (e.target.files.length > 0) {
                this.loadFile(e.target.files[0]);
            }
        };
        input.click();
    }

    setupResizeHandler() {
        let resizeTimeout;
        window.addEventListener('resize', () => {
            clearTimeout(resizeTimeout);
            resizeTimeout = setTimeout(() => {
                if (this.currentMode === 'split') {
                    this.handleSplitModeResize();
                }
            }, 150);
        });
    }

    handleSplitModeResize() {
        const windowWidth = window.innerWidth;
        const editorPanel = document.getElementById('editor-panel');
        const previewPanel = document.getElementById('preview-panel');

        // Сбрасываем все inline стили
        editorPanel.style.maxHeight = '';
        previewPanel.style.maxHeight = '';
        editorPanel.style.flex = '';
        previewPanel.style.flex = '';
        editorPanel.style.minWidth = '';
        previewPanel.style.minWidth = '';
        editorPanel.style.maxWidth = '';
        previewPanel.style.maxWidth = '';

        if (windowWidth <= 768) {
            // На мобильных - вертикальное разделение
            editorPanel.style.maxHeight = '50vh';
            previewPanel.style.maxHeight = '50vh';
        }
        // Для больших экранов используем CSS правила
    }

    // Обновление UI
    updateUI() {
        // Обновляем значения в настройках
        document.getElementById('content-type').value = this.settings.contentType;
        document.getElementById('font-size').value = this.settings.fontSize;
        document.getElementById('line-height').value = this.settings.lineHeight;

        document.getElementById('font-size-value').textContent = this.settings.fontSize + 'px';
        document.getElementById('line-height-value').textContent = this.settings.lineHeight;

        // Обновляем отображение лимитов контента
        this.updateContentLimitsDisplay();

        this.updateEditorStyles();
    }

    // Обработка клавиш
    handleKeyDown(e) {
        // Ctrl+S для сохранения
        if (e.ctrlKey && e.key === 's') {
            e.preventDefault();
            this.saveDocument();
        }

        // Ctrl+E для переключения режима предпросмотра
        if (e.ctrlKey && e.key === 'e') {
            e.preventDefault();
            this.togglePreview();
        }

        // Tab для отступов в коде
        if (e.key === 'Tab') {
            e.preventDefault();
            const start = this.editor.selectionStart;
            const end = this.editor.selectionEnd;
            const text = this.editor.textContent;
            this.editor.textContent = text.substring(0, start) + '    ' + text.substring(end);
            this.editor.selectionStart = this.editor.selectionEnd = start + 4;
        }

        // Enter для переноса строк (стандартное поведение)
        if (e.key === 'Enter') {
            // Не вмешиваемся в стандартное поведение Enter
            // Позволяем браузеру обрабатывать перенос строк
        }
    }

    togglePreview() {
        const modes = ['edit', 'preview', 'split'];
        const currentIndex = modes.indexOf(this.currentMode);
        this.setMode(modes[(currentIndex + 1) % modes.length]);
    }
}

// Инициализация приложения
document.addEventListener('DOMContentLoaded', () => {
    window.mebEditor = new MEBEditor();
});
