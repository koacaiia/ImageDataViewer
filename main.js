import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
	getStorage,
	ref,
	listAll,
	getDownloadURL,
	deleteObject
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";

const firebaseConfig = {
	apiKey: "AIzaSyDLzmZyt5nZwCk98iZ6wi01y7Jxio1ppZQ",
	authDomain: "fine-bondedwarehouse.firebaseapp.com",
	databaseURL: "https://fine-bondedwarehouse-default-rtdb.asia-southeast1.firebasedatabase.app",
	projectId: "fine-bondedwarehouse",
	storageBucket: "fine-bondedwarehouse.appspot.com",
	messagingSenderId: "415417723331",
	appId: "1:415417723331:web:15212f190062886281b576",
	measurementId: "G-SWBR4359JQ"
};

const app = initializeApp(firebaseConfig);
const storage = getStorage(app);

const folderInput = document.getElementById("folderInput");
const loadBtn = document.getElementById("loadBtn");
const clearBtn = document.getElementById("clearBtn");
const deleteSubtreeBtn = document.getElementById("deleteSubtreeBtn");
const statusEl = document.getElementById("status");
const imageGrid = document.getElementById("imageGrid");
const pathTree = document.getElementById("pathTree");
const fileListEl = document.getElementById("fileList");
const fileListTitleEl = document.getElementById("fileListTitle");

function setStatus(message, isError = false) {
	statusEl.textContent = message;
	statusEl.style.color = isError ? "#b91c1c" : "#374151";
}

function formatStorageError(error) {
	const message = error?.message || "알 수 없는 오류";
	const code = error?.code || "";

	if (
		message.includes("has been blocked by CORS policy") ||
		message.includes("preflight request") ||
		message.includes("Failed to fetch")
	) {
		return "CORS 오류: Firebase Storage 버킷에서 현재 도메인(127.0.0.1:5500/localhost:5500)을 허용하도록 CORS 설정이 필요합니다.";
	}

	if (code === "storage/unauthorized") {
		return "권한 오류: Firebase Storage Rules 또는 로그인 상태를 확인하세요.";
	}

	return message;
}

function sanitizeFolderPath(rawPath) {
	const normalized = rawPath.trim();
	if (!normalized || normalized === "/") {
		return "";
	}
	return normalized.replace(/^\/+|\/+$/g, "");
}

function isImageName(name) {
	return /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(name);
}

function clearGrid() {
	imageGrid.innerHTML = "";
}

function clearFileList() {
	fileListEl.innerHTML = "";
	fileListTitleEl.textContent = "경로 내용";
}

function appendSectionTitle(text) {
	const li = document.createElement("li");
	li.textContent = text;
	li.style.fontWeight = "700";
	li.style.marginTop = "6px";
	fileListEl.appendChild(li);
}

function appendLine(text) {
	const li = document.createElement("li");
	li.textContent = text;
	fileListEl.appendChild(li);
}

function setSelectedTreeLabel(path) {
	const labels = pathTree.querySelectorAll(".treeLabel");
	labels.forEach((labelEl) => labelEl.classList.remove("active"));

	const normalizedPath = path || "";
	const selectedLabel = pathTree.querySelector(`[data-path="${normalizedPath}"] .treeLabel`);
	if (selectedLabel) {
		selectedLabel.classList.add("active");
	}
}

function flattenLeafImages(leafEntries) {
	return leafEntries.flatMap((entry) => entry.images);
}

async function collectAllFilesUnderPath(basePath) {
	const rootRef = ref(storage, basePath);
	const stack = [rootRef];
	const items = [];

	while (stack.length) {
		const currentRef = stack.pop();
		const result = await listAll(currentRef);
		items.push(...result.items);
		result.prefixes.forEach((prefixRef) => stack.push(prefixRef));
	}

	return items;
}

async function deleteFilesInBatches(itemRefs, batchSize = 20) {
	let deletedCount = 0;

	for (let index = 0; index < itemRefs.length; index += batchSize) {
		const batch = itemRefs.slice(index, index + batchSize);
		const results = await Promise.allSettled(batch.map((itemRef) => deleteObject(itemRef)));

		results.forEach((result) => {
			if (result.status === "fulfilled") {
				deletedCount += 1;
			}
		});
	}

	return deletedCount;
}

async function collectLeafPathImageMap(basePath) {
	const baseRef = basePath ? ref(storage, basePath) : ref(storage);
	const stack = [baseRef];
	const collected = [];

	while (stack.length) {
		const currentRef = stack.pop();
		const result = await listAll(currentRef);

		if (result.prefixes.length === 0) {
			const leafImages = result.items.filter((itemRef) => isImageName(itemRef.name));
			if (leafImages.length) {
				collected.push({
					path: currentRef.fullPath || "/",
					images: leafImages
				});
			}
			continue;
		}

		result.prefixes.forEach((prefixRef) => stack.push(prefixRef));
	}

	return collected;
}

function renderSubPathContents(result, targetPath) {
	const folders = [...result.prefixes].map((prefixRef) => prefixRef.name).sort((a, b) => a.localeCompare(b));
	const files = [...result.items].map((itemRef) => itemRef.name).sort((a, b) => a.localeCompare(b));

	appendSectionTitle(`[${targetPath}] 하위 경로 내용`);

	if (!folders.length && !files.length) {
		appendLine("- 하위 폴더/파일이 없습니다.");
		return;
	}

	appendLine(`- 하위 폴더 ${folders.length}개`);
	folders.forEach((folderName) => appendLine(`  · ${folderName}/`));

	appendLine(`- 파일 ${files.length}개`);
	files.forEach((fileName) => appendLine(`  · ${fileName}`));
}

function renderLeafFileList(leafEntries) {
	const totalCount = leafEntries.reduce((sum, entry) => sum + entry.images.length, 0);

	appendSectionTitle("최하위 경로 이미지 파일 목록");
	if (!totalCount) {
		appendLine("- 0개");
		return;
	}

	appendLine(`- 총 ${totalCount}개`);
	const sortedEntries = [...leafEntries].sort((a, b) => a.path.localeCompare(b.path));
	sortedEntries.forEach((entry) => {
		appendLine(`- [${entry.path}]`);
		entry.images
			.map((itemRef) => itemRef.fullPath)
			.sort((a, b) => a.localeCompare(b))
			.forEach((fullPath) => appendLine(`  · ${fullPath}`));
	});
}

function createTreeNode(path, name) {
	const li = document.createElement("li");
	li.dataset.path = path;
	li.dataset.loaded = "false";

	const row = document.createElement("div");
	row.className = "treeRow";

	const toggleBtn = document.createElement("button");
	toggleBtn.type = "button";
	toggleBtn.className = "treeToggle";
	toggleBtn.textContent = "▸";

	const labelBtn = document.createElement("button");
	labelBtn.type = "button";
	labelBtn.className = "treeLabel";
	labelBtn.textContent = name;

	const children = document.createElement("ul");
	children.className = "treeChildren";
	children.hidden = true;

	row.append(toggleBtn, labelBtn);
	li.append(row, children);

	toggleBtn.addEventListener("click", async () => {
		if (children.hidden) {
			await loadTreeChildren(li);
			children.hidden = false;
			toggleBtn.textContent = "▾";
		} else {
			children.hidden = true;
			toggleBtn.textContent = "▸";
		}
	});

	labelBtn.addEventListener("click", async () => {
		folderInput.value = path || "/";
		setSelectedTreeLabel(path);
		await renderFiles(path);
	});

	return li;
}

async function loadTreeChildren(nodeEl) {
	if (nodeEl.dataset.loaded === "true") {
		return;
	}

	const nodePath = nodeEl.dataset.path || "";
	const childrenEl = nodeEl.querySelector(".treeChildren");

	try {
		const nodeRef = nodePath ? ref(storage, nodePath) : ref(storage);
		const result = await listAll(nodeRef);
		const folderRefs = [...result.prefixes].sort((a, b) => a.name.localeCompare(b.name));

		if (!folderRefs.length) {
			const toggleBtn = nodeEl.querySelector(".treeToggle");
			toggleBtn.textContent = "·";
			toggleBtn.disabled = true;
			nodeEl.dataset.loaded = "true";
			return;
		}

		folderRefs.forEach((folderRef) => {
			const childNode = createTreeNode(folderRef.fullPath, folderRef.name);
			childrenEl.appendChild(childNode);
		});

		nodeEl.dataset.loaded = "true";
	} catch (error) {
		setStatus(`트리 로드 실패: ${formatStorageError(error)}`, true);
	}
}

async function renderPathTree(initialPath = "") {
	pathTree.innerHTML = "";

	const rootNode = createTreeNode("", "/");
	pathTree.appendChild(rootNode);

	await loadTreeChildren(rootNode);

	const rootChildren = rootNode.querySelector(".treeChildren");
	const rootToggle = rootNode.querySelector(".treeToggle");
	rootChildren.hidden = false;
	if (!rootToggle.disabled) {
		rootToggle.textContent = "▾";
	}

	setSelectedTreeLabel(initialPath);
}

function createFileCard(itemRef, downloadUrl, currentFolder) {
	const card = document.createElement("div");
	card.className = "card";

	let previewEl;
	if (isImageName(itemRef.name)) {
		const img = document.createElement("img");
		img.className = "thumb";
		img.src = downloadUrl;
		img.alt = itemRef.name;
		previewEl = img;
	} else {
		const fileBox = document.createElement("div");
		fileBox.className = "thumb";
		fileBox.style.display = "flex";
		fileBox.style.alignItems = "center";
		fileBox.style.justifyContent = "center";
		fileBox.style.fontWeight = "700";
		fileBox.style.color = "#374151";
		fileBox.textContent = "FILE";
		previewEl = fileBox;
	}

	const name = document.createElement("div");
	name.className = "name";
	name.textContent = itemRef.fullPath;

	const actions = document.createElement("div");
	actions.className = "actions";

	const openLink = document.createElement("a");
	openLink.href = downloadUrl;
	openLink.target = "_blank";
	openLink.rel = "noreferrer noopener";
	openLink.textContent = "미리보기";

	const deleteBtn = document.createElement("button");
	deleteBtn.textContent = "삭제";
	deleteBtn.addEventListener("click", async () => {
		const shouldDelete = window.confirm(`정말 삭제하시겠습니까?\n${itemRef.fullPath}`);
		if (!shouldDelete) {
			return;
		}

		deleteBtn.disabled = true;
		const previousText = deleteBtn.textContent;
		deleteBtn.textContent = "삭제 중...";

		try {
			await deleteObject(itemRef);
			setStatus(`${itemRef.name} 삭제 완료`);
			await renderFiles(currentFolder || "");
		} catch (error) {
			setStatus(`삭제 실패: ${formatStorageError(error)}`, true);
		} finally {
			deleteBtn.disabled = false;
			deleteBtn.textContent = previousText;
		}
	});

	actions.append(openLink, deleteBtn);
	card.append(previewEl, name, actions);
	return card;
}

async function renderFiles(folderPath) {
	clearGrid();
	clearFileList();

	const targetPath = folderPath || "/";
	fileListTitleEl.textContent = `${targetPath} 경로 내용`;
	setStatus(`${targetPath} 경로를 불러오는 중...`);

	try {
		const folderRef = folderPath ? ref(storage, folderPath) : ref(storage);
		const result = await listAll(folderRef);
		const topFolders = result.prefixes.map((prefixRef) => prefixRef.name);
		const leafEntries = await collectLeafPathImageMap(folderPath);

		renderSubPathContents(result, targetPath);
		renderLeafFileList(leafEntries);

		let previewRefs = [...result.items];
		let fromLeafPath = false;

		if (previewRefs.length === 0 && topFolders.length > 0) {
			previewRefs = flattenLeafImages(leafEntries);
			fromLeafPath = previewRefs.length > 0;
		}

		if (previewRefs.length === 0) {
			if (topFolders.length) {
				setStatus(`표시할 파일이 없고 하위 폴더 ${topFolders.length}개가 있습니다.`);
			} else {
				setStatus("표시할 파일이 없습니다.");
			}
			return;
		}

		const cards = await Promise.all(
			previewRefs.map(async (itemRef) => {
				const url = await getDownloadURL(itemRef);
				return createFileCard(itemRef, url, folderPath);
			})
		);

		cards.forEach((card) => imageGrid.appendChild(card));

		if (fromLeafPath) {
			setStatus(`현재 경로 파일이 없어 최하위 경로 이미지 ${previewRefs.length}개를 미리보기로 표시했습니다.`);
		} else {
			setStatus(`현재 경로 파일 ${previewRefs.length}개를 미리보기로 표시했습니다.`);
		}
	} catch (error) {
		setStatus(`오류: ${formatStorageError(error)}`, true);
	}
}

loadBtn.addEventListener("click", async () => {
	const folderPath = sanitizeFolderPath(folderInput.value);
	setSelectedTreeLabel(folderPath);
	await renderFiles(folderPath);
});

clearBtn.addEventListener("click", () => {
	clearGrid();
	clearFileList();
	setStatus("초기화되었습니다.");
});

deleteSubtreeBtn.addEventListener("click", async () => {
	const folderPath = sanitizeFolderPath(folderInput.value);

	if (!folderPath) {
		setStatus("삭제할 경로를 지정하세요. 루트(/) 전체 삭제는 허용되지 않습니다.", true);
		return;
	}

	const confirmMessage = `지정 경로와 하위폴더의 모든 파일을 삭제합니다.\n\n대상 경로: ${folderPath}\n\n계속하시겠습니까?`;
	const shouldDelete = window.confirm(confirmMessage);
	if (!shouldDelete) {
		return;
	}

	deleteSubtreeBtn.disabled = true;
	const prevText = deleteSubtreeBtn.textContent;
	deleteSubtreeBtn.textContent = "삭제 중...";

	try {
		setStatus(`${folderPath} 경로 하위 파일 수집 중...`);
		const allItems = await collectAllFilesUnderPath(folderPath);

		if (!allItems.length) {
			setStatus("삭제할 파일이 없습니다.");
			return;
		}

		setStatus(`총 ${allItems.length}개 파일 삭제 중...`);
		const deletedCount = await deleteFilesInBatches(allItems);
		setStatus(`삭제 완료: ${deletedCount}/${allItems.length}개 파일`);

		await renderPathTree(folderPath);
		setSelectedTreeLabel(folderPath);
		await renderFiles(folderPath);
	} catch (error) {
		setStatus(`하위폴더 자료 삭제 실패: ${formatStorageError(error)}`, true);
	} finally {
		deleteSubtreeBtn.disabled = false;
		deleteSubtreeBtn.textContent = prevText;
	}
});

const initialPath = sanitizeFolderPath(folderInput.value);
renderPathTree(initialPath);
renderFiles(initialPath);
