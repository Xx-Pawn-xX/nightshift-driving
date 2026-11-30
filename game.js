
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

// ==========================================
// NIGHTSHIFT - 3D DRIVING GAME
// ==========================================

const container = document.getElementById('game-container');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9bb7ca);
scene.fog = new THREE.Fog(0x9bb7ca, 100, 750);

const camera = new THREE.PerspectiveCamera(
    65,
    window.innerWidth / window.innerHeight,
    0.1,
    3000
);

camera.position.set(0, 7, 14);

const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance'
});

renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

container.appendChild(renderer.domElement);

// ==========================================
// GAME STATE
// ==========================================

const state = {
    started: false,
    paused: false,

    speed: 0,
    maxSpeed: 260,
    acceleration: 75,
    braking: 125,

    steering: 0,
    nitro: 100,
    nitroActive: false,

    distance: 0,
    bestSpeed: 0,

    cameraMode: 0,

    keys: {}
};

const clock = new THREE.Clock();

const ROAD_WIDTH = 20;
const WORLD_LENGTH = 12000;

// ==========================================
// LIGHTING
// ==========================================

const ambient = new THREE.HemisphereLight(
    0xc6e5ff,
    0x536047,
    2.0
);

scene.add(ambient);

const sun = new THREE.DirectionalLight(
    0xffe1b4,
    3.0
);

sun.position.set(-120, 180, 80);
sun.castShadow = true;

sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -100;
sun.shadow.camera.right = 100;
sun.shadow.camera.top = 120;
sun.shadow.camera.bottom = -120;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 500;

sun.shadow.bias = -0.0003;

scene.add(sun);

// ==========================================
// MATERIALS
// ==========================================

const mat = (color, roughness = 0.7, metalness = 0) => {
    return new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness
    });
};

const materials = {
    road: mat(0x252a30, 0.95),
    roadLine: mat(0xf4f3e8),
    grass: mat(0x53694d),
    darkGrass: mat(0x354c3c),
    concrete: mat(0x777e81),
    white: mat(0xffffff),
    black: mat(0x11151b),
    glass: new THREE.MeshStandardMaterial({
        color: 0x102c42,
        roughness: 0.15,
        metalness: 0.7,
        transparent: true,
        opacity: 0.85
    }),
    tree: mat(0x254c38),
    trunk: mat(0x59402d),
    mountain: mat(0x647b80),
    building: mat(0x77828d)
};

// ==========================================
// HELPER FUNCTIONS
// ==========================================

function box(parent, width, height, depth, material, x, y, z) {
    const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(width, height, depth),
        material
    );

    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    parent.add(mesh);

    return mesh;
}

function cylinder(parent, radiusTop, radiusBottom, height, material, x, y, z) {
    const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(
            radiusTop,
            radiusBottom,
            height,
            12
        ),
        material
    );

    mesh.position.set(x, y, z);
    mesh.castShadow = true;

    parent.add(mesh);

    return mesh;
}

// ==========================================
// ENVIRONMENT
// ==========================================

// Ground
const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(20000, WORLD_LENGTH),
    materials.grass
);

ground.rotation.x = -Math.PI / 2;
ground.position.set(0, -0.12, -WORLD_LENGTH / 2);
ground.receiveShadow = true;

scene.add(ground);

// Road
const road = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD_WIDTH, WORLD_LENGTH),
    materials.road
);

road.rotation.x = -Math.PI / 2;
road.position.set(0, 0, -WORLD_LENGTH / 2);
road.receiveShadow = true;

scene.add(road);

// Road shoulders
for (const side of [-1, 1]) {
    const shoulder = new THREE.Mesh(
        new THREE.PlaneGeometry(2, WORLD_LENGTH),
        materials.concrete
    );

    shoulder.rotation.x = -Math.PI / 2;
    shoulder.position.set(side * 11, 0.015, -WORLD_LENGTH / 2);

    scene.add(shoulder);
}

// Road markings
const markings = new THREE.Group();

for (let z = 20; z > -WORLD_LENGTH; z -= 24) {
    // Center divider
    const line = new THREE.Mesh(
        new THREE.PlaneGeometry(0.17, 9),
        materials.roadLine
    );

    line.rotation.x = -Math.PI / 2;
    line.position.set(0, 0.025, z);

    markings.add(line);

    // Edge lines
    for (const x of [-9.3, 9.3]) {
        const edge = new THREE.Mesh(
            new THREE.PlaneGeometry(0.2, 24),
            materials.roadLine
        );

        edge.rotation.x = -Math.PI / 2;
        edge.position.set(x, 0.025, z - 7);

        markings.add(edge);
    }
}

scene.add(markings);

// ==========================================
// SCENERY
// ==========================================

const scenery = [];

function createTree(x, z, scale = 1) {
    const group = new THREE.Group();

    cylinder(
        group,
        0.22 * scale,
        0.35 * scale,
        3 * scale,
        materials.trunk,
        0,
        1.5 * scale,
        0
    );

    const leaves = new THREE.Mesh(
        new THREE.ConeGeometry(1.6 * scale, 4.5 * scale, 7),
        materials.tree
    );

    leaves.position.y = 4 * scale;
    leaves.castShadow = true;

    group.add(leaves);

    group.position.set(x, 0, z);

    scene.add(group);

    scenery.push({
        object: group,
        type: 'tree',
        x,
        offset: Math.random() * 100
    });
}

function createBuilding(x, z, scale = 1) {
    const group = new THREE.Group();

    const height = 8 + Math.random() * 20;

    const building = box(
        group,
        7 * scale,
        height * scale,
        7 * scale,
        materials.building,
        0,
        height * scale / 2,
        0
    );

    const roof = box(
        group,
        7.5 * scale,
        0.7 * scale,
        7.5 * scale,
        materials.concrete,
        0,
        height * scale,
        0
    );

    // Windows
    const windowMat = mat(0x9bc7d7, 0.3, 0.2);

    for (let y = 2; y < height; y += 4) {
        for (let side = -1; side <= 1; side += 2) {
            box(
                group,
                0.08,
                1.7 * scale,
                1.3 * scale,
                windowMat,
                side * 3.54 * scale,
                y * scale,
                0
            );
        }
    }

    group.position.set(x, 0, z);
    scene.add(group);

    scenery.push({
        object: group,
        type: 'building',
        x
    });
}

function createStreetlight(x, z) {
    const group = new THREE.Group();

    cylinder(
        group,
        0.09,
        0.14,
        7,
        materials.black,
        0,
        3.5,
        0
    );

    const arm = box(
        group,
        1.7,
        0.1,
        0.12,
        materials.black,
        -0.75,
        7,
        0
    );

    const lampMat = new THREE.MeshBasicMaterial({
        color: 0xffe5b3
    });

    box(
        group,
        0.55,
        0.17,
        0.4,
        lampMat,
        -1.4,
        6.9,
        0
    );

    group.position.set(x, 0, z);
    scene.add(group);

    scenery.push({
        object: group,
        type: 'light',
        x
    });
}

// Populate the world
for (let z = 60; z > -1150; z -= 20) {
    for (const side of [-1, 1]) {
        const x = side * (17 + Math.random() * 35);

        if (Math.random() > 0.24) {
            createTree(
                x,
                z + Math.random() * 10,
                0.7 + Math.random() * 1.1
            );
        }

        if (Math.random() > 0.91) {
            createBuilding(
                side * (35 + Math.random() * 20),
                z,
                0.7 + Math.random() * 0.8
            );
        }

        if (z % 80 === 0) {
            createStreetlight(side * 12.5, z);
        }
    }
}

// Distant mountains
for (let i = 0; i < 30; i++) {
    const mountain = new THREE.Mesh(
        new THREE.ConeGeometry(
            30 + Math.random() * 35,
            60 + Math.random() * 60,
            5
        ),
        materials.mountain
    );

    const side = i % 2 === 0 ? -1 : 1;

    mountain.position.set(
        side * (100 + Math.random() * 180),
        15,
        -i * 160 - 100
    );

    mountain.castShadow = true;
    scene.add(mountain);
}

// ==========================================
// PLAYER CAR
// ==========================================

const car = new THREE.Group();

scene.add(car);

const carPaint = new THREE.MeshPhysicalMaterial({
    color: 0xc41632,
    metalness: 0.78,
    roughness: 0.23,
    clearcoat: 1,
    clearcoatRoughness: 0.1
});

const darkPaint = mat(0x171b23, 0.35, 0.6);

const tireMat = mat(0x101116, 0.95);
const rimMat = mat(0xb9c6d0, 0.25, 0.85);

const redLight = new THREE.MeshBasicMaterial({
    color: 0xff142e
});

const headlightMat = new THREE.MeshBasicMaterial({
    color: 0xe7f7ff
});

// Main body
box(
    car,
    2.3,
    0.65,
    4.8,
    carPaint,
    0,
    0.9,
    0
);

// Hood
box(
    car,
    2.25,
    0.27,
    1.45,
    carPaint,
    0,
    1.25,
    -1.5
);

// Rear section
box(
    car,
    2.25,
    0.3,
    1.2,
    carPaint,
    0,
    1.25,
    1.65
);

// Cabin
const cabin = box(
    car,
    1.85,
    0.85,
    2.2,
    darkPaint,
    0,
    1.72,
    0.05
);

// Windows
box(
    car,
    1.9,
    0.57,
    1.75,
    materials.glass,
    0,
    1.82,
    0.05
);

// Front windshield
box(
    car,
    1.83,
    0.64,
    0.08,
    materials.glass,
    0,
    1.82,
    -1.05
).rotation.x = -0.22;

// Rear windshield
box(
    car,
    1.83,
    0.64,
    0.08,
    materials.glass,
    0,
    1.82,
    1.15
).rotation.x = 0.22;

// Spoiler
box(
    car,
    2.5,
    0.12,
    0.35,
    darkPaint,
    0,
    1.75,
    2.05
);

// Spoiler supports
for (const x of [-0.75, 0.75]) {
    box(car, 0.08, 0.35, 0.08, rimMat, x, 1.57, 2.0);
}

// Front bumper
box(car, 2.35, 0.3, 0.2, darkPaint, 0, 0.65, -2.42);

// Rear diffuser
box(car, 2.1, 0.3, 0.2, darkPaint, 0, 0.6, 2.42);

// Headlights and taillights
for (const x of [-0.8, 0.8]) {
    box(car, 0.55, 0.15, 0.07, headlightMat, x, 1.2, -2.43);
    box(car, 0.6, 0.15, 0.07, redLight, x, 1.15, 2.44);
}

// Exhausts
for (const x of [-0.7, 0.7]) {
    cylinder(
        car,
        0.12,
        0.12,
        0.22,
        rimMat,
        x,
        0.55,
        2.48
    ).rotation.x = Math.PI / 2;
}

// Wheels
const wheels = [];

for (const x of [-1.17, 1.17]) {
    for (const z of [-1.55, 1.55]) {
        const wheel = new THREE.Group();

        wheel.position.set(x, 0.58, z);

        const tire = new THREE.Mesh(
            new THREE.CylinderGeometry(0.48, 0.48, 0.3, 32),
            tireMat
        );

        tire.rotation.z = Math.PI / 2;
        tire.castShadow = true;
        wheel.add(tire);

        const rim = new THREE.Mesh(
            new THREE.CylinderGeometry(0.29, 0.29, 0.32, 24),
            rimMat
        );

        rim.rotation.z = Math.PI / 2;
        wheel.add(rim);

        // Hub
        const hub = new THREE.Mesh(
            new THREE.CylinderGeometry(0.09, 0.09, 0.34, 16),
            darkPaint
        );

        hub.rotation.z = Math.PI / 2;
        wheel.add(hub);

        car.add(wheel);
        wheels.push(wheel);
    }
}

// Headlights
for (const x of [-0.8, 0.8]) {
    const light = new THREE.SpotLight(
        0xd8efff,
        12,
        65,
        Math.PI / 5,
        0.5,
        1
    );

    light.position.set(x, 1.1, -2.3);
    light.target.position.set(x, 0, -35);

    car.add(light);
    car.add(light.target);
}

car.position.set(0, 0, 0);

// ==========================================
// CAR SHADOW
// ==========================================

const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(2.2, 32),
    new THREE.MeshBasicMaterial({
        color: 0x05080c,
        transparent: true,
        opacity: 0.35
    })
);

shadow.rotation.x = -Math.PI / 2;
shadow.scale.set(1, 1.8, 1);
shadow.position.y = 0.03;

car.add(shadow);

// ==========================================
// DRIVING INPUT
// ==========================================

window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();

    state.keys[key] = true;

    if (
        ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ']
        .includes(key)
    ) {
        event.preventDefault();
    }

    if (key === 'c' && !event.repeat) {
        state.cameraMode = (state.cameraMode + 1) % 3;
    }

    if (key === 'escape' && state.started) {
        togglePause();
    }
});

window.addEventListener('keyup', (event) => {
    state.keys[event.key.toLowerCase()] = false;
});

window.addEventListener('blur', () => {
    state.keys = {};
    if (state.started && !state.paused) togglePause();
});

// ==========================================
// DRIVING PHYSICS
// ==========================================

function updatePhysics(dt) {
    if (!state.started || state.paused) return;

    const keys = state.keys;

    const accelerate =
        keys['w'] || keys['arrowup'];

    const brake =
        keys['s'] || keys['arrowdown'];

    const left =
        keys['a'] || keys['arrowleft'];

    const right =
        keys['d'] || keys['arrowright'];

    const handbrake = keys[' '];
    const nitro = keys['shift'] && state.nitro > 0;

    state.nitroActive = nitro;

    // Acceleration
    if (accelerate) {
        state.speed += state.acceleration * dt;
    } else {
        state.speed -= 16 * dt;
    }

    // Braking and reverse
    if (brake) {
        state.speed -= state.speed > 0
            ? state.braking * dt
            : -35 * dt;
    }

    // Nitro
    if (nitro && state.speed > 15) {
        state.speed += 105 * dt;
        state.nitro -= 23 * dt;
    } else {
        state.nitro += 5 * dt;
    }

    state.nitro = THREE.MathUtils.clamp(
        state.nitro,
        0,
        100
    );

    // Maximum speed
    const maxSpeed = nitro ? 340 : state.maxSpeed;

    state.speed = THREE.MathUtils.clamp(
        state.speed,
        -45,
        maxSpeed
    );

    // Steering
    let steerInput = 0;

    if (left) steerInput += 1;
    if (right) steerInput -= 1;

    const steerStrength = Math.min(
        Math.abs(state.speed) / 45,
        1
    );

    const steerTarget = steerInput * steerStrength;

    state.steering = THREE.MathUtils.lerp(
        state.steering,
        steerTarget,
        Math.min(dt * (handbrake ? 7 : 4), 1)
    );

    // Steering effectiveness
    const driftMultiplier = handbrake ? 1.7 : 1;

    const movementDirection = state.speed >= 0 ? 1 : -1;

    car.position.x +=
        state.steering *
        state.speed *
        dt *
        0.014 *
        movementDirection *
        driftMultiplier;

    // Road boundary / off-road behavior
    const offRoad = Math.abs(car.position.x) > 8.5;

    if (offRoad) {
        state.speed *= Math.max(0, 1 - dt * 1.1);
    }

    car.position.x = THREE.MathUtils.clamp(
        car.position.x,
        -16,
        16
    );

    // Forward / reverse movement
    car.position.z -= state.speed * dt / 3.6;

    // Visual body movement
    car.rotation.y = THREE.MathUtils.lerp(
        car.rotation.y,
        state.steering * 0.11,
        dt * 5
    );

    const driftTilt = handbrake ? 0.045 : 0;

    car.rotation.z = THREE.MathUtils.lerp(
        car.rotation.z,
        -state.steering * 0.09 + driftTilt * state.steering,
        dt * 5
    );

    // Suspension movement
    car.position.y = Math.sin(clock.elapsedTime * 12) *
        Math.min(Math.abs(state.speed) / 250, 1) * 0.025;

    // Wheel rotation
    for (const wheel of wheels) {
        wheel.rotation.x -= state.speed * dt * 0.04;
    }

    // Distance
    state.distance += Math.abs(state.speed) * dt / 3600;

    state.bestSpeed = Math.max(
        state.bestSpeed,
        Math.abs(state.speed)
    );

    // Update environment
    updateScenery();
}

// ==========================================
// INFINITE SCENERY
// ==========================================

function updateScenery() {
    for (const item of scenery) {
        const object = item.object;

        if (object.position.z > car.position.z + 90) {
            object.position.z -= 1200;
        }
    }
}

// ==========================================
// CAMERA SYSTEM
// ==========================================

const cameraTarget = new THREE.Vector3();
const desiredCamera = new THREE.Vector3();

function updateCamera(dt) {
    let height = 5.5;
    let distance = 11;
    let lookDistance = -13;

    if (state.cameraMode === 1) {
        height = 3.2;
        distance = 7;
        lookDistance = -18;
    }

    if (state.cameraMode === 2) {
        height = 2.3;
        distance = -3.2;
        lookDistance = -20;
    }

    desiredCamera.set(
        car.position.x * 0.72,
        height,
        car.position.z + distance
    );

    if (state.cameraMode === 2) {
        desiredCamera.z = car.position.z - 3.2;
    }

    camera.position.lerp(
        desiredCamera,
        Math.min(dt * 3.5, 1)
    );

    cameraTarget.set(
        car.position.x * 0.5,
        1.1,
        car.position.z + lookDistance
    );

    camera.lookAt(cameraTarget);

    // Camera FOV increases slightly with speed
    const targetFov = 65 + Math.min(
        Math.abs(state.speed) / 340 * 8,
        8
    );

    camera.fov = THREE.MathUtils.lerp(
        camera.fov,
        targetFov,
        dt * 2
    );

    camera.updateProjectionMatrix();
}

// ==========================================
// HUD
// ==========================================

function updateHUD() {
    const speed = Math.abs(state.speed);

    document.getElementById('speed').textContent =
        Math.floor(speed).toString().padStart(3, '0');

    document.getElementById('speed-fill').style.width =
        Math.min(speed / 340 * 100, 100) + '%';

    document.getElementById('best-speed').textContent =
        Math.floor(state.bestSpeed) + ' KM/H';

    document.getElementById('distance').textContent =
        state.distance.toFixed(2) + ' KM';

    // Gears
    let gear = 'N';

    if (state.speed < -2) {
        gear = 'R';
    } else if (speed > 2) {
        gear = Math.min(
            8,
            Math.max(1, Math.ceil(speed / 34))
        ).toString();
    }

    document.getElementById('gear').textContent = gear;

    // RPM
    const rpm = state.speed < -2
        ? 1000 + speed * 25
        : 900 + (speed / 340) * 7100;

    const displayRPM = Math.min(
        8000,
        Math.floor(rpm)
    );

    document.getElementById('rpm-number').textContent =
        displayRPM.toString().padStart(4, '0');

    document.getElementById('rpm-fill').style.width =
        Math.min(displayRPM / 8000 * 100, 100) + '%';

    // Nitro
    document.getElementById('nitro-percent').textContent =
        Math.floor(state.nitro) + '%';

    document.getElementById('nitro-fill').style.width =
        state.nitro + '%';

    // Engine status
    document.getElementById('engine-status').textContent =
        state.nitroActive ? 'BOOST ACTIVE' :
        speed > 1 ? 'RUNNING' : 'IDLE';

    document.getElementById('gear-mode').textContent =
        state.nitroActive ? 'NITRO' : 'SPORT';
}

// ==========================================
// GAME LOOP
// ==========================================

function animate() {
    requestAnimationFrame(animate);

    const dt = Math.min(clock.getDelta(), 0.05);

    if (state.started && !state.paused) {
        updatePhysics(dt);
        updateCamera(dt);
        updateHUD();
    }

    renderer.render(scene, camera);
}

animate();

// ==========================================
// GAME MENU
// ==========================================

function startGame() {
    state.started = true;
    state.paused = false;

    document.getElementById('start-screen')
        .classList.add('hidden');

    document.getElementById('pause-screen')
        .classList.add('hidden');

    document.getElementById('hud').style.display = 'block';

    clock.getDelta();
}

function togglePause() {
    if (!state.started) return;

    state.paused = !state.paused;

    document.getElementById('pause-screen')
        .classList.toggle('hidden', !state.paused);

    if (state.paused) {
        state.keys = {};
    }

    clock.getDelta();
}

function restartGame() {
    state.speed = 0;
    state.steering = 0;
    state.nitro = 100;
    state.distance = 0;
    state.bestSpeed = 0;

    car.position.set(0, 0, 0);
    car.rotation.set(0, 0, 0);

    camera.position.set(0, 7, 14);

    startGame();
}

document.getElementById('start-btn')
    .addEventListener('click', startGame);

document.getElementById('pause-btn')
    .addEventListener('click', togglePause);

document.getElementById('resume-btn')
    .addEventListener('click', togglePause);

document.getElementById('restart-btn')
    .addEventListener('click', restartGame);

// ==========================================
// RESPONSIVE RESOLUTION
// ==========================================

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();

    renderer.setSize(
        window.innerWidth,
        window.innerHeight
    );

    renderer.setPixelRatio(
        Math.min(window.devicePixelRatio, 2)
    );
});

// Initial setup
document.getElementById('hud').style.display = 'block';
document.getElementById('loading').style.display = 'none';

console.log('NIGHTSHIFT engine initialized.');
