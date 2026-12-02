/**
 * Game state definitions and transition manager for Horology Pantograph.
 * Establishes the six core lifecycle states for Phase 01 and future phases.
 */

export const GameState = Object.freeze({
    LOADING: 'LOADING',
    MENU: 'MENU',
    LEVEL_INTRO: 'LEVEL_INTRO',
    PLAYING: 'PLAYING',
    PAUSED: 'PAUSED',
    LEVEL_COMPLETE: 'LEVEL_COMPLETE',
    GAME_OVER: 'GAME_OVER',
});

const VALID_STATES = new Set(Object.values(GameState));

export class StateManager {
    /**
     * @param {string} [initialState=GameState.LOADING]
     */
    constructor(initialState = GameState.LOADING) {
        if (!VALID_STATES.has(initialState)) {
            throw new Error(`Invalid initial game state: ${initialState}`);
        }

        this.current = initialState;
        this.previous = null;
        this.elapsedInState = 0;
        /** @type {Set<(next: string, prev: string | null) => void>} */
        this._listeners = new Set();
    }

    /**
     * Subscribe to state transition notifications.
     * @param {(next: string, prev: string | null) => void} listener
     * @returns {() => void} Unsubscribe callback.
     */
    onChange(listener) {
        this._listeners.add(listener);
        return () => this._listeners.delete(listener);
    }

    /**
     * Transition to a target state.
     * @param {string} nextState
     * @returns {boolean} True if state changed.
     */
    setState(nextState) {
        if (!VALID_STATES.has(nextState)) {
            throw new Error(`Attempted transition to unknown state: ${nextState}`);
        }
        if (nextState === this.current) {
            return false;
        }

        const prev = this.current;
        this.previous = prev;
        this.current = nextState;
        this.elapsedInState = 0;

        for (const listener of this._listeners) {
            listener(nextState, prev);
        }
        return true;
    }

    /**
     * @param {string} state
     * @returns {boolean}
     */
    is(state) {
        return this.current === state;
    }

    /**
     * @param {...string} states
     * @returns {boolean}
     */
    isAny(...states) {
        return states.includes(this.current);
    }

    /**
     * Advance time spent in the active state.
     * @param {number} dt Delta time in seconds.
     */
    update(dt) {
        this.elapsedInState += dt;
    }
}
