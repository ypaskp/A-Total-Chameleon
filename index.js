// --- 1. カラー定義 ---
const COLORS = {
    WHITE:  { hex: 0xffffff, name: 'WHITE',  code: '#ffffff' },
    RED:    { hex: 0xff3366, name: 'RED',    code: '#ff3366' },
    GREEN:  { hex: 0x33ff66, name: 'GREEN',  code: '#33ff66' },
    BLUE:   { hex: 0x3366ff, name: 'BLUE',   code: '#3366ff' },
    YELLOW: { hex: 0xffff33, name: 'YELLOW', code: '#ffff33' }
};

const ZONE_COLORS = {
    TOP_LEFT: COLORS.RED,
    TOP_RIGHT: COLORS.GREEN,
    BOTTOM_LEFT: COLORS.BLUE,
    BOTTOM_RIGHT: COLORS.YELLOW
};

// --- 2. ゲーム変数 ---
let scene, camera, renderer;
let player, oni, oniVision;
let keys = {};
let playerHp = 100;
let timeLeft = 60;
let alertLevel = 0;
let isMoving = false;
let activeColor = COLORS.WHITE;
let currentZoneColor = COLORS.WHITE;
let isGameRunning = false;
let lastTime = performance.now();
let colorPools = [];
let bullets = [];

// --- 3. ゲーム開始（HTMLのボタンから呼ばれる） ---
function startGame() {
    document.getElementById('start-overlay').style.display = 'none';
    init3D();
    isGameRunning = true;
    
    // 1秒ごとにタイムリミットを減らすタイマー
    const timer = setInterval(() => {
        if (!isGameRunning) { clearInterval(timer); return; }
        timeLeft--;
        document.getElementById('time-left').textContent = timeLeft;
        if (timeLeft <= 0) {
            endGame(true);
            clearInterval(timer);
        }
    }, 1000);
}

// --- 4. 3D空間の初期化 ---
function init3D() {
    const container = document.getElementById('game-container');
    
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020208);
    scene.fog = new THREE.FogExp2(0x020208, 0.03);

    camera = new THREE.PerspectiveCamera(60, container.clientWidth / container.clientHeight, 0.1, 1000);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    container.appendChild(renderer.domElement);

    // ライティング
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.15);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.6);
    dirLight.position.set(10, 50, 10);
    scene.add(dirLight);

    // 各オブジェクトの生成
    createStage();
    createPlayer();
    createOni();

    // 入力イベントリスナー
    window.addEventListener('resize', onWindowResize);
    window.addEventListener('keydown', e => keys[e.code] = true);
    window.addEventListener('keyup', e => keys[e.code] = false);

    animate();
}

// --- 5. ステージとペイントプール生成 ---
function createStage() {
    const size = 60;
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 512;
    const ctx = canvas.getContext('2d');
    
    // 床を4色に塗り分ける
    ctx.fillStyle = COLORS.RED.code; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = COLORS.GREEN.code; ctx.fillRect(256, 0, 256, 256);
    ctx.fillStyle = COLORS.BLUE.code; ctx.fillRect(0, 256, 256, 256);
    ctx.fillStyle = COLORS.YELLOW.code; ctx.fillRect(256, 256, 256, 256);

    const texture = new THREE.CanvasTexture(canvas);
    const floorMat = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size), floorMat);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    // 外壁の生成
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x0a0a15 });
    const wallGeo = new THREE.BoxGeometry(size, 4, 1);
    const walls = [
        new THREE.Mesh(wallGeo, wallMat),
        new THREE.Mesh(wallGeo, wallMat),
        new THREE.Mesh(new THREE.BoxGeometry(1, 4, size), wallMat),
        new THREE.Mesh(new THREE.BoxGeometry(1, 4, size), wallMat)
    ];
    walls[0].position.set(0, 2, -30);
    walls[1].position.set(0, 2, 30);
    walls[2].position.set(-30, 2, 0);
    walls[3].position.set(30, 2, 0);
    walls.forEach(w => scene.add(w));

    // 中央のインクプール（4色）
    const poolColors = [COLORS.RED, COLORS.GREEN, COLORS.BLUE, COLORS.YELLOW];
    const poolPositions = [
        new THREE.Vector3(-4, 0.02, -4),
        new THREE.Vector3(4, 0.02, -4),
        new THREE.Vector3(-4, 0.02, 4),
        new THREE.Vector3(4, 0.02, 4)
    ];

    poolColors.forEach((color, i) => {
        const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.8, 1.2, 32),
            new THREE.MeshBasicMaterial({ color: color.hex, side: THREE.DoubleSide })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.copy(poolPositions[i]);
        scene.add(ring);

        // プールを照らすライト
        const light = new THREE.PointLight(color.hex, 1.5, 5);
        light.position.copy(poolPositions[i]);
        light.position.y = 0.5;
        scene.add(light);

        colorPools.push({ position: poolPositions[i], color: color });
    });
}

// --- 6. プレイヤー（カメレオン）生成 ---
function createPlayer() {
    player = new THREE.Group();

    // 胴体
    const bodyGeo = new THREE.CylinderGeometry(0.3, 0.4, 1.2, 16);
    const bodyMat = new THREE.MeshStandardMaterial({ color: COLORS.WHITE.hex, roughness: 0.4 });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.rotation.x = Math.PI / 2;
    body.position.y = 0.4;
    player.add(body);

    // 頭
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 16), bodyMat);
    head.position.set(0, 0.5, 0.6);
    player.add(head);

    // 飛び出た目
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
    const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), eyeMat);
    leftEye.position.set(-0.25, 0.6, 0.7);
    const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), eyeMat);
    rightEye.position.set(0.25, 0.6, 0.7);
    player.add(leftEye);
    player.add(rightEye);

    player.position.set(0, 0, 20);
    scene.add(player);
}

// --- 7. 鬼（ハンター）生成 ---
function createOni() {
    oni = new THREE.Group();

    // 胴体
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.8, 1.2), new THREE.MeshStandardMaterial({ color: 0x11111a }));
    body.position.y = 0.9;
    oni.add(body);

    // 赤いバイザー
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.15, 0.2), new THREE.MeshBasicMaterial({ color: 0xff0055 }));
    visor.position.set(0, 1.4, 0.55);
    oni.add(visor);

    // ライフル
    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 1.0), new THREE.MeshStandardMaterial({ color: 0x22222b }));
    gun.position.set(0.6, 0.9, 0.4);
    oni.add(gun);

    oni.position.set(0, 0, -15);
    scene.add(oni);

    // 鬼の視界コーン（赤いサーチライト）
    oniVision = new THREE.Mesh(
        new THREE.ConeGeometry(4.5, 15, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xff0033, transparent: true, opacity: 0.2, depthWrite: false })
    );
    oniVision.rotation.x = -Math.PI / 2;
    oniVision.position.set(0, 0.5, 7.5);
    oni.add(oniVision);

    oni.userData = {
        angle: 0,
        speed: 4.5,
        state: 'patrol',
        shootCooldown: 0
    };
}

// --- 8. プレイヤーの移動制御 ---
function updatePlayer(delta) {
    const moveSpeed = 8.0;
    let moveX = 0, moveZ = 0;

    if (keys['KeyW'] || keys['ArrowUp']) moveZ = -1;
    if (keys['KeyS'] || keys['ArrowDown']) moveZ = 1;
    if (keys['KeyA'] || keys['ArrowLeft']) moveX = -1;
    if (keys['KeyD'] || keys['ArrowRight']) moveX = 1;

    if (moveX !== 0 || moveZ !== 0) {
        isMoving = true;
        player.rotation.y = Math.atan2(moveX, moveZ);
        player.position.x += moveX * moveSpeed * delta;
        player.position.z += moveZ * moveSpeed * delta;

        // ステージ外に出ないように制限
        player.position.x = Math.max(-29, Math.min(29, player.position.x));
        player.position.z = Math.max(-29, Math.min(29, player.position.z));
    } else {
        isMoving = false;
    }

    // インクプール（色塗り）の接触判定
    colorPools.forEach(pool => {
        if (player.position.distanceTo(pool.position) < 1.3) {
            if (activeColor !== pool.color) {
                activeColor = pool.color;
                player.children[0].material.color.setHex(pool.color.hex);
                player.children[1].material.color.setHex(pool.color.hex);
                document.getElementById('color-name').textContent = pool.color.name;
                document.getElementById('color-name').style.color = pool.color.code;
            }
        }
    });
}

// --- 9. 擬態（カモフラージュ）判定 ---
function checkCamouflage() {
    const px = player.position.x, pz = player.position.z;

    // 立っている床の判定
    if (px < 0 && pz < 0) currentZoneColor = ZONE_COLORS.TOP_LEFT;
    else if (px >= 0 && pz < 0) currentZoneColor = ZONE_COLORS.TOP_RIGHT;
    else if (px < 0 && pz >= 0) currentZoneColor = ZONE_COLORS.BOTTOM_LEFT;
    else if (px >= 0 && pz >= 0) currentZoneColor = ZONE_COLORS.BOTTOM_RIGHT;

    const stealthStatus = document.getElementById('stealth-status');

    // 「床と同じ色」かつ「動いていない」なら擬態成功
    if (activeColor === currentZoneColor && !isMoving) {
        stealthStatus.textContent = "CAMOUFLAGED (SAFE)";
        stealthStatus.style.color = "#39ff14";
        return true;
    } else {
        stealthStatus.textContent = "UNVEILED (RISK)";
        stealthStatus.style.color = "#ffcc00";
        return false;
    }
}

// --- 10. 鬼（ハンター）のAIと索敵 ---
function updateOni(delta) {
    const isCamouflaged = checkCamouflage();
    const toPlayer = new THREE.Vector3().subVectors(player.position, oni.position);
    const distance = toPlayer.length();
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(oni.quaternion);
    
    toPlayer.normalize();
    const angle = forward.dot(toPlayer);
    const inSight = (distance < 15 && angle > 0.88); // 視野角約30度以内

    const alertBar = document.getElementById('alert-bar');
    const alertLabel = document.getElementById('alert-label');

    if (inSight && !isCamouflaged) {
        // 発見時：警戒レベルが急上昇
        alertLevel = Math.min(100, alertLevel + 80 * delta);
        alertLabel.textContent = "⚠️ DETECTED!";
        alertLabel.style.color = "#ff0055";
        oni.userData.state = 'attack';
    } else {
        // 未発見時：警戒レベルが徐々に減少
        alertLevel = Math.max(0, alertLevel - 30 * delta);
        if (alertLevel === 0) {
            alertLabel.textContent = "STABLE";
            alertLabel.style.color = "#39ff14";
            oni.userData.state = 'patrol';
        }
    }
    alertBar.style.width = `${alertLevel}%`;

    if (oni.userData.state === 'attack') {
        // 攻撃モード：プレイヤーの方を振り向く
        oni.rotation.y = Math.atan2(player.position.x - oni.position.x, player.position.z - oni.position.z);
        if (alertLevel >= 100) {
            oni.userData.shootCooldown -= delta;
            if (oni.userData.shootCooldown <= 0) {
                shootBullet();
                oni.userData.shootCooldown = 0.3; // 連射速度（秒）
            }
        }
    } else {
        // 巡回モード：円を描くようにステージをパトロール
        oni.userData.angle += 0.5 * delta;
        const targetX = Math.sin(oni.userData.angle) * 18;
        const targetZ = Math.cos(oni.userData.angle * 0.5) * 18;
        const moveDir = new THREE.Vector3(targetX - oni.position.x, 0, targetZ - oni.position.z);
        if (moveDir.length() > 0.1) {
            moveDir.normalize();
            oni.rotation.y = Math.atan2(moveDir.x, moveDir.z);
            oni.position.addScaledVector(moveDir, oni.userData.speed * delta);
        }
    }
}

// --- 11. 弾丸の生成と物理・当たり判定 ---
function shootBullet() {
    const bullet = new THREE.Mesh(
        new THREE.SphereGeometry(0.2, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0x39ff14 })
    );
    bullet.position.copy(oni.position);
    bullet.position.y = 0.9;
    
    const dir = new THREE.Vector3().subVectors(player.position, oni.position).normalize();
    bullet.userData = { direction: dir, speed: 20.0 };
    scene.add(bullet);
    bullets.push(bullet);
}

function updateBullets(delta) {
    for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.position.addScaledVector(b.userData.direction, b.userData.speed * delta);

        // プレイヤーへの被弾判定
        if (b.position.distanceTo(player.position) < 0.7) {
            playerHp = Math.max(0, playerHp - 15);
            document.getElementById('hp-val').textContent = playerHp;
            scene.remove(b);
            bullets.splice(i, 1);
            if (playerHp <= 0) endGame(false);
            continue;
        }
        
        // 射程外の弾を削除
        if (b.position.length() > 50) {
            scene.remove(b);
            bullets.splice(i, 1);
        }
    }
}

// --- 12. カメラの追従 ---
function updateCamera() {
    const offset = new THREE.Vector3(0, 8, 12);
    camera.position.lerp(player.position.clone().add(offset), 0.1);
    camera.lookAt(player.position);
}

// --- 13. メインフレームループ ---
function animate() {
    if (!isGameRunning) return;
    requestAnimationFrame(animate);

    const now = performance.now();
    const delta = (now - lastTime) / 1000;
    lastTime = now;

    updatePlayer(delta);
    updateOni(delta);
    updateBullets(delta);
    updateCamera();

    renderer.render(scene, camera);
}

// --- 14. ゲーム終了処理 ---
function endGame(success) {
    isGameRunning = false;
    document.getElementById('end-overlay').style.display = 'flex';
    if (success) {
        document.getElementById('end-title').textContent = "MISSION CLEAR";
        document.getElementById('end-title').style.color = "#39ff14";
        document.getElementById('end-desc').textContent = "完璧な擬態でハンターの猛攻を耐え抜いた！";
    } else {
        document.getElementById('end-title').textContent = "GAME OVER";
        document.getElementById('end-title').style.color = "#ff0055";
        document.getElementById('end-desc').textContent = "ハンターに発見され、撃ち抜かれてしまった。";
    }
}

// --- 15. ウィンドウサイズ調整 ---
function onWindowResize() {
    const container = document.getElementById('game-container');
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
}
