
// ============================================================================
// Document Picker: mdBrowser
// ============================================================================
(function() {
    // The host the picker posts to: the one the page published (the MD Browser's
    // host object), else the panel's own `vscode` handle.
    function _mdBrowser_host() { return window.__tomVscodeApi || vscode; }
    var _mdBrowser_groups = [];
    var _mdBrowser_projects = [];
    var _mdBrowser_quests = [];
    var _mdBrowser_files = [];
    var _mdBrowser_selectedGroup = '';
    var _mdBrowser_selectedProject = '';
    var _mdBrowser_selectedQuest = '';
    var _mdBrowser_selectedFile = '';

    function _mdBrowser_effectiveGroup() {
        if (_mdBrowser_selectedGroup === 'project') return _mdBrowser_selectedProject;
        if (_mdBrowser_selectedGroup === 'quests') return _mdBrowser_selectedQuest;
        return _mdBrowser_selectedGroup;
    }

    function _mdBrowser_updateUI() {
        
        var groupSel = document.getElementById('mdBrowser-group');
        if (groupSel) {
            groupSel.innerHTML = (_mdBrowser_groups || []).map(function(g) {
                return '<option value="' + g.id + '"' + (g.id === _mdBrowser_selectedGroup ? ' selected' : '') + '>' + g.label + '</option>';
            }).join('');
        }

        var projectSel = document.getElementById('mdBrowser-project');
        var projectLabel = document.getElementById('mdBrowser-project-label');
        if (projectSel) {
            if (_mdBrowser_selectedGroup === 'project' && (_mdBrowser_projects || []).length > 0) {
                if (projectLabel) projectLabel.style.display = '';
                projectSel.style.display = '';
                projectSel.innerHTML = '<option value="">(Select project)</option>' + (_mdBrowser_projects || []).map(function(pp) {
                    return '<option value="' + pp.id + '"' + (pp.id === _mdBrowser_selectedProject ? ' selected' : '') + '>' + pp.label + '</option>';
                }).join('');
            } else {
                if (projectLabel) projectLabel.style.display = 'none';
                projectSel.style.display = 'none';
                projectSel.innerHTML = '';
            }
        }

        var questSel = document.getElementById('mdBrowser-quest');
        var questLabel = document.getElementById('mdBrowser-quest-label');
        if (questSel) {
            if (_mdBrowser_selectedGroup === 'quests' && (_mdBrowser_quests || []).length > 0) {
                if (questLabel) questLabel.style.display = '';
                questSel.style.display = '';
                questSel.innerHTML = '<option value="">(Select quest)</option>' + (_mdBrowser_quests || []).map(function(qq) {
                    return '<option value="' + qq.id + '"' + (qq.id === _mdBrowser_selectedQuest ? ' selected' : '') + '>' + qq.label + '</option>';
                }).join('');
            } else {
                if (questLabel) questLabel.style.display = 'none';
                questSel.style.display = 'none';
                questSel.innerHTML = '';
            }
        }
        

        var fileSel = document.getElementById('mdBrowser-file');
        if (fileSel) {
            
            if (_mdBrowser_selectedGroup === 'other') {
                fileSel.style.display = 'none';
            } else {
                fileSel.style.display = '';
                fileSel.innerHTML = '<option value="">(Select file)</option>' + (_mdBrowser_files || []).map(function(f) {
                    return '<option value="' + f + '"' + (f === _mdBrowser_selectedFile ? ' selected' : '') + '>' + f + '</option>';
                }).join('');
            }
            
        }

        
        var otherInput = document.getElementById('mdBrowser-other-input');
        var otherBrowse = document.getElementById('mdBrowser-other-browse');
        if (otherInput && otherBrowse) {
            if (_mdBrowser_selectedGroup === 'other') {
                otherInput.style.display = '';
                otherBrowse.style.display = '';
            } else {
                otherInput.style.display = 'none';
                otherBrowse.style.display = 'none';
            }
        }
        
    }

    function _mdBrowser_selectGroup(group) {
        _mdBrowser_selectedGroup = (group === 'projects' ? 'project' : (group || ''));
        _mdBrowser_selectedProject = '';
        _mdBrowser_selectedQuest = '';
        _mdBrowser_selectedFile = '';
        _mdBrowser_updateUI();
        if (_mdBrowser_selectedGroup !== 'project' && _mdBrowser_selectedGroup !== 'quests' && _mdBrowser_selectedGroup !== 'other') {
            _mdBrowser_host().postMessage({ type: 'mdBrowserGetFiles', group: _mdBrowser_selectedGroup });
        }
    }

    function _mdBrowser_selectProject(proj) {
        _mdBrowser_selectedProject = proj || '';
        _mdBrowser_selectedFile = '';
        _mdBrowser_updateUI();
        if (_mdBrowser_selectedProject) {
            _mdBrowser_host().postMessage({ type: 'mdBrowserGetFiles', group: _mdBrowser_selectedProject });
        }
    }

    function _mdBrowser_selectQuest(quest) {
        _mdBrowser_selectedQuest = quest || '';
        _mdBrowser_selectedFile = '';
        _mdBrowser_updateUI();
        if (_mdBrowser_selectedQuest) {
            _mdBrowser_host().postMessage({ type: 'mdBrowserGetFiles', group: _mdBrowser_selectedQuest });
        }
    }

    function _mdBrowser_selectFile(file) {
        _mdBrowser_selectedFile = file || '';
        if (_mdBrowser_selectedFile) {
            _mdBrowser_host().postMessage({ type: 'mdBrowserLoadFile', file: _mdBrowser_selectedFile, group: _mdBrowser_effectiveGroup() });
        }
    }

    function _mdBrowser_setGroups(groups, projects, quests) {
        _mdBrowser_groups = groups || [];
        _mdBrowser_projects = projects || [];
        _mdBrowser_quests = quests || [];
        _mdBrowser_updateUI();
    }

    function _mdBrowser_setFiles(files, selectedFile) {
        _mdBrowser_files = files || [];
        if (selectedFile) _mdBrowser_selectedFile = selectedFile;
        else if (_mdBrowser_files.length > 0 && !_mdBrowser_selectedFile) _mdBrowser_selectedFile = _mdBrowser_files[0];
        _mdBrowser_updateUI();
        if (_mdBrowser_selectedFile) {
            _mdBrowser_host().postMessage({ type: 'mdBrowserLoadFile', file: _mdBrowser_selectedFile, group: _mdBrowser_effectiveGroup() });
        }
    }

    function _mdBrowser_getSelectedFile() { return _mdBrowser_selectedFile; }
    function _mdBrowser_getEffectiveGroup() { return _mdBrowser_effectiveGroup(); }

    function _mdBrowser_setSelectedFile(filePath) {
        _mdBrowser_selectedFile = filePath || '';
        _mdBrowser_updateUI();
    }

    // ---- Wire up DOM event listeners ----
    setTimeout(function() {
        
        var groupSel = document.getElementById('mdBrowser-group');
        if (groupSel) groupSel.addEventListener('change', function() { _mdBrowser_selectGroup(groupSel.value); });
        var projectSel = document.getElementById('mdBrowser-project');
        if (projectSel) projectSel.addEventListener('change', function() { _mdBrowser_selectProject(projectSel.value); });
        var questSel = document.getElementById('mdBrowser-quest');
        if (questSel) questSel.addEventListener('change', function() { _mdBrowser_selectQuest(questSel.value); });
        
        var fileSel = document.getElementById('mdBrowser-file');
        if (fileSel) fileSel.addEventListener('change', function() { _mdBrowser_selectFile(fileSel.value); });
        
        var otherInput = document.getElementById('mdBrowser-other-input');
        if (otherInput) {
            otherInput.addEventListener('keydown', function(e) {
                if (e.key === 'Enter') {
                    _mdBrowser_selectedFile = otherInput.value;
                    _mdBrowser_host().postMessage({ type: 'mdBrowserLoadFile', file: otherInput.value, group: 'other' });
                }
            });
        }
        var otherBrowse = document.getElementById('mdBrowser-other-browse');
        if (otherBrowse) otherBrowse.addEventListener('click', function() {
            _mdBrowser_host().postMessage({ type: 'mdBrowserBrowseFile' });
        });
        
    }, 0);

    // ---- Message listener ----
    window.addEventListener('message', function(e) {
        var msg = e.data;
        if (!msg || !msg.type) return;
        if (msg.type === 'mdBrowserGroups') {
            _mdBrowser_setGroups(msg.groups, msg.projects, msg.quests);
        } else if (msg.type === 'mdBrowserFiles') {
            _mdBrowser_setFiles(msg.files, msg.selectedFile);
        } else if (msg.type === 'mdBrowserBrowsedFile') {
            var otherInput = document.getElementById('mdBrowser-other-input');
            if (otherInput) otherInput.value = msg.file || '';
            _mdBrowser_selectedFile = msg.file || '';
            if (_mdBrowser_selectedFile) {
                _mdBrowser_host().postMessage({ type: 'mdBrowserLoadFile', file: _mdBrowser_selectedFile, group: 'other' });
            }
        }
    });

    // ---- Expose API on window ----
    window['mdBrowser_selectGroup'] = _mdBrowser_selectGroup;
    window['mdBrowser_selectProject'] = _mdBrowser_selectProject;
    window['mdBrowser_selectQuest'] = _mdBrowser_selectQuest;
    window['mdBrowser_selectFile'] = _mdBrowser_selectFile;
    window['mdBrowser_updateUI'] = _mdBrowser_updateUI;
    window['mdBrowser_setGroups'] = _mdBrowser_setGroups;
    window['mdBrowser_setFiles'] = _mdBrowser_setFiles;
    window['mdBrowser_getSelectedFile'] = _mdBrowser_getSelectedFile;
    window['mdBrowser_getEffectiveGroup'] = _mdBrowser_getEffectiveGroup;
    window['mdBrowser_setSelectedFile'] = _mdBrowser_setSelectedFile;
})();
