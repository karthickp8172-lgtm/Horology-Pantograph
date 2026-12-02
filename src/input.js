import { GAME_CONFIG, INPUT_KEYS } from './config.js';

const PREVENT_DEFAULT_KEYS = new Set([
    INPUT_KEYS.UP,
    INPUT_KEYS.DOWN,
    INPUT_KEYS.LEFT,
    INPUT_KEYS.RIGHT,
]);

/**
 * Handles keyboard and mouse/pointer input in logical canvas coordinates.
 * Phase 01 provides movement/control key tracking and left-click/release state
 * without pantograph physics.
 */
export class InputManager {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {{ logicalWidth?: number, logicalHeight?: number }} [options]
     */
    constructor(canvas, options = {}) {
        this.canvas = canvas;
        this.logicalWidth = options.logicalWidth ?? GAME_CONFIG.logicalWidth;
        this.logicalHeight = options.logicalHeight ?? GAME_CONFIG.logicalHeight;

        /** @type {Set<string>} */
        this._keysDown = new Set();
        /** @type {Set<string>} */
        this._keysPressed = new Set();
        /** @type {Set<string>} */
        this._keysReleased = new Set();

        this.mouse = {
            x: this.logicalWidth * 0.5,
            y: this.logicalHeight * 0.5,
            isDown: false,
            justPressed: false,
            justReleased: false,
            isInside: false,
        };

        this._bound = false;
        this._onKeyDown = this._handleKeyDown.bind(this);
        this._onKeyUp = this._handleKeyUp.bind(this);
        this._onMouseMove = this._handleMouseMove.bind(this);
        this._onMouseDown = this._handleMouseDown.bind(this);
        this._onMouseUp = this._handleMouseUp.bind(this);
        this._onMouseLeave = this._handleMouseLeave.bind(this);
        this._onTouchStart = this._handleTouchStart.bind(this);
        this._onTouchMove = this._handleTouchMove.bind(this);
        this._onTouchEnd = this._handleTouchEnd.bind(this);
        this._onBlur = this._handleBlur.bind(this);
    }

    attach() {
        if (this._bound) {
            return;
        }
        window.addEventListener('keydown', this._onKeyDown);
        window.addEventListener('keyup', this._onKeyUp);
        window.addEventListener('blur', this._onBlur);

        this.canvas.addEventListener('mousemove', this._onMouseMove);
        this.canvas.addEventListener('mousedown', this._onMouseDown);
        window.addEventListener('mouseup', this._onMouseUp);
        this.canvas.addEventListener('mouseleave', this._onMouseLeave);

        this.canvas.addEventListener('touchstart', this._onTouchStart, { passive: false });
        this.canvas.addEventListener('touchmove', this._onTouchMove, { passive: false });
        window.addEventListener('touchend', this._onTouchEnd);
        window.addEventListener('touchcancel', this._onTouchEnd);

        this._bound = true;
    }

    detach() {
        if (!this._bound) {
            return;
        }
        window.removeEventListener('keydown', this._onKeyDown);
        window.removeEventListener('keyup', this._onKeyUp);
        window.removeEventListener('blur', this._onBlur);

        this.canvas.removeEventListener('mousemove', this._onMouseMove);
        this.canvas.removeEventListener('mousedown', this._onMouseDown);
        window.removeEventListener('mouseup', this._onMouseUp);
        this.canvas.removeEventListener('mouseleave', this._onMouseLeave);

        this.canvas.removeEventListener('touchstart', this._onTouchStart);
        this.canvas.removeEventListener('touchmove', this._onTouchMove);
        window.removeEventListener('touchend', this._onTouchEnd);
        window.removeEventListener('touchcancel', this._onTouchEnd);

        this._bound = false;
    }

    /**
     * Clears one-frame edge flags at the end of each update step.
     */
    endFrame() {
        this._keysPressed.clear();
        this._keysReleased.clear();
        this.mouse.justPressed = false;
        this.mouse.justReleased = false;
    }

    /**
     * @param {string} code KeyboardEvent.code (e.g. 'ArrowUp', 'KeyR', 'Escape', 'KeyM')
     * @returns {boolean}
     */
    isKeyDown(code) {
        return this._keysDown.has(code);
    }

    /**
     * @param {string} code
     * @returns {boolean}
     */
    wasKeyPressed(code) {
        return this._keysPressed.has(code);
    }

    /**
     * @param {string} code
     * @returns {boolean}
     */
    wasKeyReleased(code) {
        return this._keysReleased.has(code);
    }

    /**
     * Returns directional intent from arrow keys or WASD.
     * @returns {{ x: number, y: number }}
     */
    getDirectionVector() {
        const right =
            this.isKeyDown(INPUT_KEYS.RIGHT) || this.isKeyDown(INPUT_KEYS.ALT_RIGHT) ? 1 : 0;
        const left =
            this.isKeyDown(INPUT_KEYS.LEFT) || this.isKeyDown(INPUT_KEYS.ALT_LEFT) ? 1 : 0;
        const down =
            this.isKeyDown(INPUT_KEYS.DOWN) || this.isKeyDown(INPUT_KEYS.ALT_DOWN) ? 1 : 0;
        const up =
            this.isKeyDown(INPUT_KEYS.UP) || this.isKeyDown(INPUT_KEYS.ALT_UP) ? 1 : 0;

        return {
            x: right - left,
            y: down - up,
        };
    }

    /**
     * Converts viewport client coordinates into logical canvas coordinates.
     * @param {number} clientX
     * @param {number} clientY
     */
    _updatePointerCoordinates(clientX, clientY) {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
            return;
        }
        const scale = Math.min(
            rect.width / this.logicalWidth,
            rect.height / this.logicalHeight
        );
        if (scale <= 0) {
            return;
        }

        const offsetX = (rect.width - this.logicalWidth * scale) * 0.5;
        const offsetY = (rect.height - this.logicalHeight * scale) * 0.5;
        const localX = (clientX - rect.left - offsetX) / scale;
        const localY = (clientY - rect.top - offsetY) / scale;

        this.mouse.x = Math.max(0, Math.min(this.logicalWidth, localX));
        this.mouse.y = Math.max(0, Math.min(this.logicalHeight, localY));
        this.mouse.isInside =
            clientX >= rect.left &&
            clientX <= rect.right &&
            clientY >= rect.top &&
            clientY <= rect.bottom;
    }

    /**
     * @param {KeyboardEvent} event
     */
    _handleKeyDown(event) {
        if (PREVENT_DEFAULT_KEYS.has(event.code)) {
            event.preventDefault();
        }
        if (!event.repeat && !this._keysDown.has(event.code)) {
            this._keysPressed.add(event.code);
        }
        this._keysDown.add(event.code);
    }

    /**
     * @param {KeyboardEvent} event
     */
    _handleKeyUp(event) {
        if (this._keysDown.has(event.code)) {
            this._keysDown.delete(event.code);
            this._keysReleased.add(event.code);
        }
    }

    /**
     * @param {MouseEvent} event
     */
    _handleMouseMove(event) {
        this._updatePointerCoordinates(event.clientX, event.clientY);
    }

    /**
     * @param {MouseEvent} event
     */
    _handleMouseDown(event) {
        if (event.button !== 0) {
            return;
        }
        this._updatePointerCoordinates(event.clientX, event.clientY);
        if (!this.mouse.isDown) {
            this.mouse.justPressed = true;
        }
        this.mouse.isDown = true;
    }

    /**
     * @param {MouseEvent} event
     */
    _handleMouseUp(event) {
        if (event.button !== 0) {
            return;
        }
        this._updatePointerCoordinates(event.clientX, event.clientY);
        if (this.mouse.isDown) {
            this.mouse.justReleased = true;
        }
        this.mouse.isDown = false;
    }

    _handleMouseLeave() {
        this.mouse.isInside = false;
    }

    /**
     * @param {TouchEvent} event
     */
    _handleTouchStart(event) {
        if (event.touches.length === 0) {
            return;
        }
        event.preventDefault();
        const touch = event.touches[0];
        this._updatePointerCoordinates(touch.clientX, touch.clientY);
        if (!this.mouse.isDown) {
            this.mouse.justPressed = true;
        }
        this.mouse.isDown = true;
    }

    /**
     * @param {TouchEvent} event
     */
    _handleTouchMove(event) {
        if (event.touches.length === 0) {
            return;
        }
        event.preventDefault();
        const touch = event.touches[0];
        this._updatePointerCoordinates(touch.clientX, touch.clientY);
    }

    _handleTouchEnd() {
        if (this.mouse.isDown) {
            this.mouse.justReleased = true;
        }
        this.mouse.isDown = false;
    }

    _handleBlur() {
        this._keysDown.clear();
        this._keysPressed.clear();
        this._keysReleased.clear();
        this.mouse.isDown = false;
        this.mouse.justPressed = false;
        this.mouse.justReleased = false;
    }
}
