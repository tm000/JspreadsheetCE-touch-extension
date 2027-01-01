var touchPlugin = (() => {
	// Create a div as the selection & resize handle
	const selHandleTL = document.createElement('div');
	const selHandleBR = document.createElement('div');
	const rszHandle = document.createElement('div');
	selHandleTL.setAttribute('id', 'selHandleTL');
	selHandleBR.setAttribute('id', 'selHandleBR');
	rszHandle.setAttribute('id', 'rszHandle');
	selHandleTL.style.position = selHandleBR.style.position = rszHandle.style.position = 'absolute';
	rszHandle.style.border = 'none';
	selHandleTL.style.zIndex = selHandleBR.style.zIndex = rszHandle.style.zIndex = 9999;

	// Define variables to control the state
	var orginx, orginy;
	var jexcelCurrent, isTouch = false;
	var isFingerDown = false, touchStartX, touchStartY, pendingMenu = null, tapMenu = null, isClosingByTap = false;
	const RESIZE_HANDLE_BASE_SIZE = 30;
	// Finger movement (px) up to which a touch is still regarded as a tap
	const TAP_TOLERANCE = 10;

	// Option setting defaults
	const defaultOptions = {
		contextMenuMode: 'icon',
		contextMenuShowDelay: 500,
		iconSize: 32,
		handleSize: RESIZE_HANDLE_BASE_SIZE,
		selectionHandleColor: 'white',
		selectionHandleBorder: 'black 1px solid',
	};

	// Defining default icons using Material Icons
	// The keys are translated when the menu is opened, because the dictionary can be set after this file is loaded
	const defaultIcon = new Map();
	defaultIcon.set('Insert a new column before', '<span class="material-symbols-outlined">&#xf425</span>');	// add_column_left
	defaultIcon.set('Insert a new column after', '<span class="material-symbols-outlined">&#xf424</span>');	// add_column_right
	defaultIcon.set('Delete selected columns', '<span class="material-symbols-outlined">&#xf82e</span>');	// cell_merge
	defaultIcon.set('Rename this column', '<span class="material-symbols-outlined">&#xf88d</span>');	// edit_square
	defaultIcon.set('Order ascending', '<span class="material-symbols-outlined">&#xe164</span>');	// sort
	defaultIcon.set('Order descending', '<span class="material-symbols-outlined">&#xe94b</span>');	// segment
	defaultIcon.set('Insert a new row before', '<span class="material-symbols-outlined">&#xf423</span>');	// add_row_above
	defaultIcon.set('Insert a new row after', '<span class="material-symbols-outlined">&#xf422</span>');	// add_row_below
	defaultIcon.set('Delete selected rows', '<span class="material-symbols-outlined">&#xf51c</span>');	// variable_remove
	defaultIcon.set('Add comments', 'notes');
	defaultIcon.set('Edit comments', 'edit_note');
	defaultIcon.set('Clear comments', 'clear_all');
	defaultIcon.set('Copy', 'content_copy');
	defaultIcon.set('Paste', 'content_paste');
	defaultIcon.set('Save as', 'save');
	defaultIcon.set('About', 'info');

	function getDefaultIcon(title) {
		const name = title.replace('...', '');
		for (const [key, icon] of defaultIcon) {
			if (name == jSuites.translate(key) || name == key) return icon;
		}
	}

	// selectedRow and selectedHeader are false or null when nothing is selected, and row 0 is a valid row
	function isHeaderSelected(index) {
		return index !== false && index != null;
	}

	// The handles are shared by all spreadsheets, so their events are passed to the plugin of the current spreadsheet
	const handlers = new WeakMap();
	function callHandler(name, ...args) {
		const handler = jexcel.current && handlers.get(jexcel.current.parent);
		if (handler) handler[name](...args);
	}
	[[selHandleTL, 'TL'], [selHandleBR, 'BR']].forEach(([handle, which]) => {
		handle.addEventListener('touchstart', (e) => callHandler('selHandleTouchstart', which, e));
		handle.addEventListener('touchend', (e) => callHandler('selHandleTouchend', e));
		handle.addEventListener('touchcancel', (e) => callHandler('selHandleTouchend', e));
		handle.addEventListener('touchmove', (e) => callHandler('selHandleTouchmove', e));
	});
	rszHandle.addEventListener('touchstart', (e) => callHandler('rszHandleTouchStart', e));
	rszHandle.addEventListener('touchend', (e) => callHandler('rszHandleTouchend', e));
	rszHandle.addEventListener('touchcancel', (e) => callHandler('rszHandleTouchend', e));
	rszHandle.addEventListener('touchmove', (e) => callHandler('rszHandleTouchmove', e));
	// The header sticks to the top of the screen while the page is scrolled
	window.addEventListener('scroll', () => {
		if (typeof jexcel !== 'undefined') callHandler('updateHandles');
	});

	var tex = {};

	tex.plugin = function(optVal = {}) {
		var options = {
			...defaultOptions, ...optVal
		};

		// Convert a position on the screen to a position in the content area, where the handles are placed
		function toContentPosition(x, y) {
			const content = jexcel.current.content;
			const contentRect = content.getBoundingClientRect();
			return {
				x: x - contentRect.left + content.scrollLeft,
				y: y - contentRect.top + content.scrollTop,
			};
		}

		function setHandlePosition(handle, x, y, size) {
			const pos = toContentPosition(x, y);
			handle.style.left = (pos.x - size / 2) + 'px';
			handle.style.top = (pos.y - size / 2) + 'px';
			handle.style.display = 'block';
		}

		function showSelectionHandle() {
			if (!jexcel.current.selectedCell) return;

			// Get visible column ID excluding hidden columns
			let col1 = parseInt(jexcel.current.selectedCell[0]);
			let col2 = parseInt(jexcel.current.selectedCell[2]);
			while (jexcel.current.cols[col1].colElement.style.display == 'none') col1++;
			while (jexcel.current.cols[col2].colElement.style.display == 'none') col2--;

			const infoTL = jexcel.current.getCellFromCoords(col1, jexcel.current.selectedCell[1]).getBoundingClientRect();
			const infoBR = jexcel.current.getCellFromCoords(col2, jexcel.current.selectedCell[3]).getBoundingClientRect();
			setHandlePosition(selHandleTL, infoTL.left, infoTL.top, options.handleSize);
			setHandlePosition(selHandleBR, infoBR.right, infoBR.bottom, options.handleSize);
		}

		function showResizeHandle() {
			if (!jexcel.current.selectedCell) return;
			const cornerCell = jexcel.current.headerContainer.children[0].getBoundingClientRect();
			const selectedCell = jexcel.current.selectedCell;

			if (jexcel.current.options.rowResize != 0 && isHeaderSelected(jexcel.current.selectedRow) && selectedCell[1] == selectedCell[3]) {
				const info = jexcel.current.rows[jexcel.current.selectedRow].element.getBoundingClientRect();
				setHandlePosition(rszHandle, cornerCell.left + cornerCell.width / 2, info.bottom + 2, RESIZE_HANDLE_BASE_SIZE);
				rszHandle.classList.add('rotate90');
			} else if (jexcel.current.options.columnResize != 0 && isHeaderSelected(jexcel.current.selectedHeader) && selectedCell[0] == selectedCell[2]) {
				const info = jexcel.current.headers[jexcel.current.selectedHeader].getBoundingClientRect();
				setHandlePosition(rszHandle, info.right, cornerCell.top + cornerCell.height / 2 + 2, RESIZE_HANDLE_BASE_SIZE);
				rszHandle.classList.remove('rotate90');
			}
		}

		// Move the displayed handles to the correct position
		function updateHandles() {
			if (!jexcel.current || !jexcel.current.selectedCell) return;
			if (selHandleBR.style.display == 'block') showSelectionHandle();
			if (rszHandle.style.display == 'block') showResizeHandle();
		}

		function hideHandles() {
			selHandleTL.style.display = 'none';
			selHandleBR.style.display = 'none';
			rszHandle.style.display = 'none';
		}

		function clearMenuTimer() {
			if (jexcel.timeControl_tex) {
				clearTimeout(jexcel.timeControl_tex);
				jexcel.timeControl_tex = null;
			}
			pendingMenu = null;
			tapMenu = null;
		}

		// Place the context menu near the specified position, inside the screen and away from the selection handles
		function placeContextMenu(contextMenu, x, y) {
			const rect = contextMenu.getBoundingClientRect();
			const left = Math.max(Math.min(x, document.documentElement.clientWidth - rect.width), 0);
			const maxTop = Math.max(window.innerHeight - rect.height, 0);
			const top = Math.max(Math.min(y, maxTop), 0);

			const handles = [selHandleTL, selHandleBR]
				.filter(handle => handle.style.display == 'block')
				.map(handle => handle.getBoundingClientRect())
				.filter(info => info.right > left && info.left < left + rect.width);
			const isOverlapping = (pos) => handles.some(info => info.bottom > pos && info.top < pos + rect.height);
			const candidates = [top];
			handles.forEach(info => candidates.push(info.bottom + 2, info.top - rect.height - 2));
			const best = candidates
				.filter(pos => pos >= 0 && pos <= maxTop && !isOverlapping(pos))
				.sort((a, b) => Math.abs(a - top) - Math.abs(b - top))[0];

			contextMenu.style.setProperty('top', (best ?? top) + 'px', 'important');
			contextMenu.style.setProperty('left', left + 'px', 'important');
		}

		function openContextMenu(ws, e, x, y) {
			if (jexcel.current != ws || ws.edition || !ws.selectedCell) return;
			const el = ws.parent.contextMenu;
			el.contextmenu.close();

			const triggerContextMenu = () => {
				// Hold the touched coordinates
				el.dataset.x = e.changedTouches[0].clientX;
				el.dataset.y = e.changedTouches[0].clientY;
				// Trigger a contextmenu event
				const cmevent = new Event('contextmenu', { bubbles: true });
				ws.getCellFromCoords(x, y).dispatchEvent(cmevent);
			};

			if (options.contextMenuMode == 'expand') {
				var items = [{
					title:'･･･',
					onclick: triggerContextMenu,
				}];
				el.contextmenu.open(e, items);
				// Reduce the size of the popup
				const div = el.children[1];
				div.style.width = 'inherit';
				div.style.paddingLeft = window.getComputedStyle(div).getPropertyValue('padding-right');
				placeContextMenu(el, e.changedTouches[0].clientX, e.changedTouches[0].clientY);
			} else {
				triggerContextMenu();
			}
		}

		function showContextMenu(ws, e, x, y) {
			if (ws.parent.contextMenu) {
				// Clear any time control
				clearMenuTimer();
				jexcel.timeControl_tex = setTimeout(function() {
					jexcel.timeControl_tex = null;
					tapMenu = () => openContextMenu(ws, e, x, y);
					if (isFingerDown) {
						// A long tap starts editing. If it doesn't, the menu is opened when the finger is released.
						pendingMenu = tapMenu;
					} else {
						tapMenu();
					}
				}, options.contextMenuShowDelay);
			}
		}

		function selHandleTouchstart(which, e) {
			// Clear any time control
			clearMenuTimer();
			if (jexcel.current.parent.contextMenu) {
				jexcel.current.parent.contextMenu.contextmenu.close();
			}
			if (which == 'TL') {
				orginx = parseInt(jexcel.current.selectedCell[0]);
				orginy = parseInt(jexcel.current.selectedCell[1]);
			} else {
				orginx = parseInt(jexcel.current.selectedCell[2]);
				orginy = parseInt(jexcel.current.selectedCell[3]);
			}
			jexcel.isMouseAction = true;
		}

		function selHandleTouchend(e) {
			if (!jexcel.current.selectedCell) return;
			let x = jexcel.current.selectedCell[0];
			let y = jexcel.current.selectedCell[1];
			isFingerDown = false;
			showSelectionHandle();
			showContextMenu(jexcel.current, e, x, y);
		}

		// Get the next visible column or row. Returns null if there is none.
		function getNextVisible(list, index, step) {
			for (let i = index + step; i >= 0 && i < list.length; i += step) {
				const el = list[i] && (list[i].colElement || list[i].element);
				if (el && el.isConnected && el.style.display != 'none') return i;
			}
			return null;
		}

		// Extend or shrink the range (first to last) up to the touched position.
		// orgin is the edge that is being moved.
		function stretchRange(first, last, orgin, position, getEdges, getNext) {
			for (;;) {
				const start = getEdges(first).start;
				const end = getEdges(last).end;
				const moving = getEdges(orgin);
				let next = null;
				if (position < start - options.handleSize) {
					next = getNext(first, -1);
					if (next !== null) first = next;
				} else if (position > end + options.handleSize) {
					next = getNext(last, 1);
					if (next !== null) last = next;
				} else if (moving.end < position && position < end) {
					next = getNext(first, 1);
					if (next !== null) first = next;
				} else if (start < position && position < moving.start) {
					next = getNext(last, -1);
					if (next !== null) last = next;
				}
				if (next === null) return { first, last, orgin };
				orgin = next;
			}
		}

		function selHandleTouchmove(e) {
			if (!jexcel.current.selectedCell) return;
			hideHandles();
			const ws = jexcel.current;
			const touch = e.touches[0];
			const [x1, y1, x2, y2] = ws.selectedCell.map(v => parseInt(v));
			const cols = stretchRange(Math.min(x1, x2), Math.max(x1, x2), orginx, touch.clientX, (x) => {
				let info = ws.headers[x].getBoundingClientRect();
				if (!info.width) info = ws.getCellFromCoords(x, y1).getBoundingClientRect();
				return { start: info.left, end: info.right };
			}, (x, step) => getNextVisible(ws.cols, x, step));
			const rows = stretchRange(Math.min(y1, y2), Math.max(y1, y2), orginy, touch.clientY, (y) => {
				const info = ws.rows[y].element.getBoundingClientRect();
				return { start: info.top, end: info.bottom };
			}, (y, step) => getNextVisible(ws.rows, y, step));
			orginx = cols.orgin;
			orginy = rows.orgin;
			ws.updateSelectionFromCoords(cols.first, rows.first, cols.last, rows.last);
			e.preventDefault();
		}

		function rszHandleTouchStart(e) {
			let touch = e.touches[0];
			clearMenuTimer();
			if (isHeaderSelected(jexcel.current.selectedRow)) {
				let rowId = jexcel.current.selectedRow;
				let row = jexcel.current.rows[rowId].element;
				let info = row.getBoundingClientRect();
				// Resize helper
				jexcel.current.resizing = {
					element: row,
					mousePosition: touch.clientY,
					row: rowId,
					height: info.height,
					styleHeight: row.style.height,
				};
				// Border indication
				row.classList.add('resizing');
			} else if (isHeaderSelected(jexcel.current.selectedHeader)) {
				let columnId = jexcel.current.selectedHeader;
				let info = jexcel.current.headers[columnId].getBoundingClientRect();
				// Resize helper
				jexcel.current.resizing = {
					mousePosition: touch.clientX,
					column: columnId,
					width: info.width,
					attrWidth: jexcel.current.cols[columnId].colElement.getAttribute('width'),
				};
				// Border indication
				jexcel.current.headers[columnId].classList.add('resizing');
				for (var i = 0; i < jexcel.current.records.length; i++) {
					if (jexcel.current.records[i][columnId]) {
						jexcel.current.records[i][columnId].element.classList.add('resizing');
					}
				}
			}

			jexcel.isMouseAction = true;
		}

		function rszHandleTouchend(e) {
			jexcel.isMouseAction = false;
			const ws = jexcel.current;
			const resizing = ws.resizing;
			if (!resizing) return;
			ws.resizing = null;

			// Remove border indication
			if (resizing.column != null) {
				ws.headers[resizing.column].classList.remove('resizing');
				ws.records.forEach(record => record[resizing.column] && record[resizing.column].element.classList.remove('resizing'));
			} else {
				resizing.element.classList.remove('resizing');
			}

			// Leave only one history from the original size to the final size
			if (resizing.size) {
				if (resizing.column != null) {
					ws.cols[resizing.column].colElement.setAttribute('width', resizing.attrWidth);
					ws.setWidth(parseInt(resizing.column), resizing.size);
				} else {
					resizing.element.style.height = resizing.styleHeight;
					ws.setHeight(resizing.row, resizing.size);
				}
			}
			updateHandles();
		}

		function rszHandleTouchmove(e) {
			const resizing = jexcel.current.resizing;
			// Resizing is ongoing
			if (resizing) {
				let touch = e.touches[0];
				if (resizing.column != null) {
					const width = Math.round(resizing.width + touch.clientX - resizing.mousePosition);
					if (width > 0) {
						resizing.size = width;
						jexcel.current.cols[resizing.column].colElement.setAttribute('width', width);
					}
				} else {
					const height = Math.round(resizing.height + touch.clientY - resizing.mousePosition);
					if (height > 0) {
						resizing.size = height;
						resizing.element.style.height = height + 'px';
					}
				}
				updateHandles();
				e.preventDefault();
			}
		}

		function closeMenuForEditing(ws) {
			// Clear any time control
			clearMenuTimer();
			if (ws.parent.contextMenu) {
				ws.parent.contextMenu.contextmenu.close();
			}
		}

		function customizeWorksheetFunction(ws) {
			ws.content.addEventListener("touchstart", (e) => {
				isTouch = true;
				isFingerDown = true;
				clearMenuTimer();
				if (ws.parent.contextMenu && ws.parent.contextMenu.contextmenu.isOpened()) {
					ws.parent.contextMenu.contextmenu.close();
				}
				if (jexcel.current && jexcel.current.edition) return;
				if (jexcel.current) {
					showSelectionHandle();
				}
				var x = e.target.getAttribute('data-x');
				var y = e.target.getAttribute('data-y');
				if (x && y && e.touches.length == 1) {
					touchStartX = e.touches[0].clientX;
					touchStartY = e.touches[0].clientY;
					showContextMenu(ws, e, x, y);
				}
			});
			ws.content.addEventListener("touchmove", (e) => {
				// The finger is scrolling, not tapping
				const touch = e.touches[0];
				if (Math.abs(touch.clientX - touchStartX) > TAP_TOLERANCE || Math.abs(touch.clientY - touchStartY) > TAP_TOLERANCE) {
					clearMenuTimer();
				}
			});
			ws.content.addEventListener("touchend", (e) => {
				isFingerDown = false;
				if (jexcel.current && !jexcel.current.edition) {
					// For when mouse events do not occur and only touch events occur
					showSelectionHandle();
				}
				if (pendingMenu) {
					const openMenu = pendingMenu;
					pendingMenu = null;
					// The browser may have already opened the menu by a long tap
					if (!ws.parent.contextMenu.contextmenu.isOpened()) openMenu();
				}
			});
			ws.content.addEventListener("touchcancel", (e) => {
				// The browser has started scrolling or zooming
				isFingerDown = false;
				if (e.target != selHandleTL && e.target != selHandleBR) clearMenuTimer();
			});
			ws.content.addEventListener("mousedown", (e) => {
				if (!isTouch) {
					hideHandles();
				}
				// On a slow device, the mouse events of a tap arrive after the menu is opened, and Jspreadsheet closes the menu
				isClosingByTap = !!(isTouch && tapMenu && ws.parent.contextMenu && ws.parent.contextMenu.contextmenu.isOpened());
			});
			ws.content.addEventListener("mouseup", (e) => {
				if (isTouch && jexcel.current && !jexcel.current.edition) {
					showSelectionHandle();
					showResizeHandle();
					if (isClosingByTap && tapMenu && !ws.parent.contextMenu.contextmenu.isOpened()) tapMenu();
				}
				isClosingByTap = false;
				isTouch = false;
			});
			ws.content.addEventListener("scroll", updateHandles);

			const defaultResetSelection = ws.resetSelection;
			ws.resetSelection = function(blur) {
				const result = defaultResetSelection(blur);
				hideHandles();
				return result;
			}
			const defaultUpdateFreezePosition = ws.updateFreezePosition;
			ws.updateFreezePosition = function() {
				defaultUpdateFreezePosition();
				if (selHandleTL.style.display == 'block') {
					showSelectionHandle();
				}
			}
			const defaultOpenEditor = ws.openEditor;
			ws.openEditor = function(cell, empty, e) {
				closeMenuForEditing(ws);
				defaultOpenEditor(cell, empty, e);
			}
			const defaultScrollControls = ws.scrollControls;
			ws.scrollControls = function(e) {
				if (!rszHandle.classList.contains('rotate90')) {
					rszHandle.style.top = jexcel.current.content.scrollTop + 'px';
				}
				defaultScrollControls(e);
			}
		}

		function setup() {
			if (typeof jexcel === 'undefined') jexcel = jspreadsheet;

			const spreadsheet = jexcel.spreadsheet.slice(-1)[0];
			const contextMenu = spreadsheet.contextMenu;
			handlers.set(spreadsheet, {
				updateHandles, selHandleTouchstart, selHandleTouchend, selHandleTouchmove,
				rszHandleTouchStart, rszHandleTouchend, rszHandleTouchmove,
			});

			const defaultContextMenuOpen = contextMenu.contextmenu.open;
			contextMenu.contextmenu.open = function(e, items) {
				defaultContextMenuOpen(e, items);
				let visible = false;
				if (options.contextMenuMode == 'icon') {
					contextMenu.style.display = 'none';
					contextMenu.style.flexDirection = 'row';
					contextMenu.style.gap = '5px';
					// If the icons don't fit in the width of the screen, they are wrapped
					contextMenu.style.flexWrap = 'wrap';
					contextMenu.style.boxSizing = 'border-box';
					contextMenu.style.width = 'max-content';
					contextMenu.style.maxWidth = '100vw';
					contextMenu.style.height = 'fit-content';
					contextMenu.style.padding = '4px';
					contextMenu.style.overflow = 'hidden';
					contextMenu.style.animation = 'none';
					[].slice.call(contextMenu.children).forEach((elm, i) => {
						if (i > 0) {	// Ignore first row header
							if (!elm.dataset.icon) {
								// Items without an icon are displayed as text
								visible = true;
								elm.style.width = 'auto';
								elm.style.height = (options.iconSize + 4) + 'px';
								elm.style.padding = '0 8px';
								elm.style.borderBottom = 'none';
								return;
							}
							elm.style.display = 'grid'
							elm.innerHTML = elm.dataset.icon;
							if (elm.innerText) visible = true;
							elm.dataset.icon = ''
							elm.style.fontFamily = 'Material Icons';
							elm.style.fontSize = options.iconSize + 'px';
							elm.style.width = (options.iconSize + 4) + 'px';
							elm.style.height = (options.iconSize + 4) + 'px';
							elm.style.overflow = 'hidden';
							elm.style.padding = '0';
							elm.style.textAlign = 'center';
							elm.style.borderBottom = 'none';
							if (elm.children.length > 0) {
								// Set styles for child element (span)
								elm.children[0].style.marginRight = '0';
								elm.children[0].style.fontSize = options.iconSize + 'px';
								elm.children[0].style.display = 'block';
							}
						}
					});
					visible && (contextMenu.style.display = 'flex');
				}
				if (visible || options.contextMenuMode != 'icon' ) {
					// Adjust context menu coordinates
					const tx = contextMenu.dataset.x;
					const ty = contextMenu.dataset.y;
					if (tx && ty) {
						delete contextMenu.dataset.x;
						delete contextMenu.dataset.y;
						placeContextMenu(contextMenu, parseInt(tx), parseInt(ty));
					} else if (options.contextMenuMode == 'icon') {
						// Opened by a right click or by a long tap of the browser. The size was changed after opening.
						const rect = contextMenu.getBoundingClientRect();
						if (window.innerWidth < rect.right) {
							contextMenu.style.left = Math.max(window.innerWidth - rect.width, 0) + 'px';
						}
						if (window.innerHeight < rect.bottom) {
							contextMenu.style.top = Math.max(window.innerHeight - rect.height, 0) + 'px';
						}
					}
				}
			}

			const defaultContextMenuClose = contextMenu.contextmenu.close;
			contextMenu.contextmenu.close = function() {
				const el = document.getElementsByClassName('jcontextmenu-focus')[0];
				if (el) {
					// In icon mode, delete display style to hide context menu.
					el.style.display = '';
				}
				defaultContextMenuClose();
			}

			spreadsheet.worksheets.forEach(ws => customizeWorksheetFunction(ws));
		}

		return () => {
			// Plugin object
			let plugin = {
				onevent : function(event, a, b, c, d) {
					switch (event) {
						case 'onbeforeselection':
							if (!jexcelCurrent || jexcelCurrent != a || !rszHandle.parentNode.parentNode.classList.contains('jtabs-selected')) {
								jexcelCurrent = a;
								// Applying option settings to handles
								selHandleTL.style.width = selHandleBR.style.width = options.handleSize + 'px';
								selHandleTL.style.height = selHandleBR.style.height = options.handleSize + 'px';
								selHandleTL.style.border = selHandleBR.style.border = options.selectionHandleBorder;
								selHandleTL.style.borderRadius = selHandleBR.style.borderRadius = options.handleSize + 'px';
								selHandleTL.style.backgroundColor = selHandleBR.style.backgroundColor = options.selectionHandleColor;
								rszHandle.style.setProperty('--rszHandleZoom', options.handleSize / 30);
								// Move handle to the active sheet
								a.content.appendChild(rszHandle);
								a.content.appendChild(selHandleTL);
								a.content.appendChild(selHandleBR);
							}
							break;
						case 'onbeforepaste':
							return b;
						case 'oneditionstart':
							// Read-only cells can't be edited, so the menu is left open
							if (!b.classList.contains('readonly')) closeMenuForEditing(a);
							break;
						case 'oncreateworksheet':
							// A worksheet was added after loading
							customizeWorksheetFunction(a);
							break;
						case 'onload':
							setup();
							break;
					}
				},
				contextMenu : function(jxls, x, y, e, items) {
					if (options.contextMenuMode == 'icon') {
						items = items.filter(item => item.type != 'line' && item.type != 'divisor')
							.map(item => {
								const icon = item.icon || getDefaultIcon(item.title || '');
								// Items without an icon are displayed as text
								return { ...item, icon, title: icon ? '' : item.title, shortcut: '' };
							}).concat({
								title:'',
								icon: 'close',
								onclick: function(item) {}
							});
					}
					return items;
				}
			};

			return plugin;
		};
	};

	return tex;
})();
