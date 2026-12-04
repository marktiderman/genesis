/**
 * Slider unit tests:
 *
 *   1. One PanResponder per slider (and per range thumb) for its life,
 *      reading the latest props through a ref: rebuilding it on every
 *      onChange dropped the gesture's start, so a drag moved one step.
 *      The rn-mock can't drive a real gesture, so the tests spy on
 *      PanResponder.create and drive the captured handlers through a
 *      drag of several moves.
 *
 *   2. snap() math must respect non-zero `min`. The exported component
 *      exposes this only indirectly through the accessibility value; we
 *      assert the visible thumb position + accessibilityValue.now reflect
 *      a correctly snapped grid.
 */
import * as React from "react";
import { useState } from "react";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PanResponder } from "react-native";
import { NativeRangeSlider, NativeSlider } from "../slider";
import { GenesisModulesProvider } from "../../native-modules";

describe("NativeSlider", () => {
  it("renders the current value via accessibilityValue", () => {
    render(<NativeSlider value={42} onChange={() => {}} testID="s" />);
    const root = screen.getByTestId("s");
    expect(root.getAttribute("aria-valuenow")).toBe("42");
    expect(root.getAttribute("aria-valuemin")).toBe("0");
    expect(root.getAttribute("aria-valuemax")).toBe("100");
  });

  it("respects non-zero min on the accessibility value (snap math grid base)", () => {
    // With min=1 step=2, valid values are 1,3,5,7,9. The slider is a
    // controlled component so the displayed value is whatever the
    // consumer passes — but accessibilityValue.min must reflect `min`,
    // not zero, so platform rotor adjusts on the right grid.
    render(
      <NativeSlider
        value={5}
        min={1}
        max={9}
        step={2}
        onChange={() => {}}
        testID="s"
      />
    );
    const root = screen.getByTestId("s");
    expect(root.getAttribute("aria-valuemin")).toBe("1");
    expect(root.getAttribute("aria-valuemax")).toBe("9");
  });

  it("keeps one responder for its life, so a re-render mid-drag doesn't drop the gesture", () => {
    const spy = vi.spyOn(PanResponder, "create");
    const onChange = vi.fn();
    const { rerender } = render(<NativeSlider value={10} onChange={onChange} />);
    const created = spy.mock.calls.length;
    rerender(<NativeSlider value={50} min={5} onChange={() => {}} />);
    expect(spy.mock.calls.length).toBe(created);
    spy.mockRestore();
  });
});

type Config = Parameters<typeof PanResponder.create>[0];

/** Captures each responder config, and drives a drag of several moves through the latest props. */
function captureResponders() {
  const configs: Config[] = [];
  const spy = vi.spyOn(PanResponder, "create").mockImplementation((cfg) => {
    configs.push(cfg);
    return { panHandlers: {} } as unknown as ReturnType<typeof PanResponder.create>;
  });
  const drag = (cfg: Config, moves: number[]) => {
    act(() => cfg.onPanResponderGrant?.({} as never, {} as never));
    for (const dx of moves) act(() => cfg.onPanResponderMove?.({} as never, { dx } as never));
  };
  return { configs, drag, restore: () => spy.mockRestore() };
}

function layout(el: HTMLElement, width: number) {
  act(() => {
    el.dispatchEvent(new CustomEvent("layout", { detail: { width, height: 44 } }));
  });
}

describe("dragging", () => {
  it("a drag of several moves follows the finger to the end value", () => {
    const { configs, drag, restore } = captureResponders();
    function Volume() {
      const [v, setV] = useState(60);
      return <NativeSlider value={v} onChange={setV} step={5} testID="s" />;
    }
    render(<Volume />);
    layout(screen.getByTestId("s"), 200);
    expect(configs).toHaveLength(1);
    // Left 40% of the track, in steps: 60 -> 20.
    drag(configs[0]!, [-10, -30, -60, -80]);
    expect(screen.getByTestId("s").getAttribute("aria-valuenow")).toBe("20");
    // A second drag starts where the first ended: right to the end.
    drag(configs[0]!, [40, 120, 200]);
    expect(screen.getByTestId("s").getAttribute("aria-valuenow")).toBe("100");
    restore();
  });

  it("range: both thumbs drag the whole way, and stop at each other", () => {
    const { configs, drag, restore } = captureResponders();
    function Price() {
      const [v, setV] = useState<[number, number]>([40, 160]);
      return <NativeRangeSlider value={v} onChange={setV} min={0} max={200} step={10} testID="r" />;
    }
    render(<Price />);
    layout(screen.getByTestId("r"), 200);
    expect(configs).toHaveLength(2);
    const [low, high] = configs as [Config, Config];
    drag(low, [10, 30, 60]);
    expect(screen.getByTestId("r-thumb-low").getAttribute("aria-valuenow")).toBe("100");
    drag(high, [-20, -50]);
    expect(screen.getByTestId("r-thumb-high").getAttribute("aria-valuenow")).toBe("110");
    // The thumbs are one step apart now, their 44pt targets overlapping on this 200pt track, so a
    // rightward drag on the minimum picks the maximum (the thumb that can follow it).
    drag(low, [100]);
    expect(screen.getByTestId("r-thumb-low").getAttribute("aria-valuenow")).toBe("100");
    expect(screen.getByTestId("r-thumb-high").getAttribute("aria-valuenow")).toBe("200");
    restore();
  });

  it("range: on a wide track, a thumb dragged past the other stops one step short of it", () => {
    const { configs, drag, restore } = captureResponders();
    function Price() {
      const [v, setV] = useState<[number, number]>([40, 160]);
      return <NativeRangeSlider value={v} onChange={setV} min={0} max={200} step={10} testID="r" />;
    }
    render(<Price />);
    // 10pt per unit: one 10-unit step is 100pt, so the thumbs' 44pt targets never overlap.
    layout(screen.getByTestId("r"), 2000);
    const [low, high] = configs as [Config, Config];
    drag(low, [1800]);
    expect(screen.getByTestId("r-thumb-low").getAttribute("aria-valuenow")).toBe("150");
    expect(screen.getByTestId("r-thumb-high").getAttribute("aria-valuenow")).toBe("160");
    drag(high, [-1800]);
    expect(screen.getByTestId("r-thumb-high").getAttribute("aria-valuenow")).toBe("160");
    drag(low, [-1500]);
    drag(high, [-1800]);
    expect(screen.getByTestId("r-thumb-high").getAttribute("aria-valuenow")).toBe("10");
    expect(screen.getByTestId("r-thumb-low").getAttribute("aria-valuenow")).toBe("0");
    restore();
  });
});

describe("Slider gestures and VoiceOver", () => {
  function fireA11y(el: HTMLElement, name: string) {
    el.dispatchEvent(new CustomEvent("accessibilityaction", { detail: name }));
  }

  it("keeps a drag that started on it: a parent ScrollView can't take it over", () => {
    const configs: Array<Parameters<typeof PanResponder.create>[0]> = [];
    const spy = vi.spyOn(PanResponder, "create").mockImplementation((cfg) => {
      configs.push(cfg);
      return { panHandlers: {} } as unknown as ReturnType<typeof PanResponder.create>;
    });
    render(<NativeSlider value={10} onChange={() => {}} />);
    render(<NativeRangeSlider value={[10, 20]} onChange={() => {}} />);
    expect(configs.length).toBeGreaterThanOrEqual(3);
    for (const cfg of configs) {
      expect(cfg.onPanResponderTerminationRequest?.({} as never, {} as never)).toBe(false);
      expect(cfg.onShouldBlockNativeResponder?.({} as never, {} as never)).toBe(true);
    }
    spy.mockRestore();
  });

  it("without the gesture module, claims only a mostly sideways move: a vertical scroll that starts on it stays the page's", () => {
    const configs: Array<Parameters<typeof PanResponder.create>[0]> = [];
    const spy = vi.spyOn(PanResponder, "create").mockImplementation((cfg) => {
      configs.push(cfg);
      return { panHandlers: {} } as unknown as ReturnType<typeof PanResponder.create>;
    });
    render(<NativeSlider value={10} onChange={() => {}} />);
    render(<NativeRangeSlider value={[10, 20]} onChange={() => {}} />);
    expect(configs.length).toBeGreaterThanOrEqual(3);
    const claims = (cfg: (typeof configs)[number], dx: number, dy: number) =>
      cfg.onMoveShouldSetPanResponder?.({} as never, { dx, dy } as never);
    for (const cfg of configs) {
      // A touch down alone is never claimed.
      expect(cfg.onStartShouldSetPanResponder?.({} as never, {} as never)).toBe(false);
      // A vertical move (a scroll) is left to the ScrollView.
      expect(claims(cfg, 2, 30)).toBe(false);
      expect(claims(cfg, -10, -40)).toBe(false);
      // A jitter of a point or two isn't a drag yet.
      expect(claims(cfg, 2, 0)).toBe(false);
      // A sideways move is the slider's.
      expect(claims(cfg, 12, 3)).toBe(true);
      expect(claims(cfg, -12, 3)).toBe(true);
    }
    spy.mockRestore();
  });

  it("is one adjustable element, named and valued, that swipe up and down step", () => {
    const onChange = vi.fn();
    render(<NativeSlider value={40} step={5} onChange={onChange} accessibilityLabel="Volume" formatValue={(v) => `${v}%`} testID="s" />);
    const root = screen.getByTestId("s");
    expect(root.getAttribute("role")).toBe("adjustable");
    expect(root.getAttribute("aria-label")).toBe("Volume");
    expect(root.getAttribute("aria-valuetext")).toBe("40%");
    expect(root.getAttribute("data-a11y-actions")).toBe("increment,decrement");
    fireA11y(root, "increment");
    expect(onChange).toHaveBeenLastCalledWith(45);
    fireA11y(root, "decrement");
    expect(onChange).toHaveBeenLastCalledWith(35);
  });

  it("range: VoiceOver's increase never lowers a thumb that starts past its bound", () => {
    const onChange = vi.fn();
    // Thumbs that meet (a value the app may hold): the minimum's bound is one step below the maximum.
    render(<NativeRangeSlider value={[100, 100]} min={0} max={200} step={10} onChange={onChange} testID="r" />);
    fireA11y(screen.getByTestId("r-thumb-low"), "increment");
    fireA11y(screen.getByTestId("r-thumb-high"), "decrement");
    expect(onChange).not.toHaveBeenCalled();
    fireA11y(screen.getByTestId("r-thumb-low"), "decrement");
    expect(onChange).toHaveBeenLastCalledWith([90, 100]);
  });

  it("range: thumbs that meet at an end keep every bound inside the range", () => {
    const onChange = vi.fn();
    const { rerender } = render(<NativeRangeSlider value={[0, 0]} min={0} max={200} step={10} onChange={onChange} testID="r" />);
    expect(screen.getByTestId("r-thumb-low").getAttribute("aria-valuemax")).toBe("0");
    expect(() => fireA11y(screen.getByTestId("r-thumb-low"), "decrement")).not.toThrow();
    expect(onChange).not.toHaveBeenCalled();
    rerender(<NativeRangeSlider value={[200, 200]} min={0} max={200} step={10} onChange={onChange} testID="r" />);
    expect(screen.getByTestId("r-thumb-high").getAttribute("aria-valuemin")).toBe("200");
    expect(() => fireA11y(screen.getByTestId("r-thumb-high"), "increment")).not.toThrow();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("doesn't step past its ends", () => {
    const onChange = vi.fn();
    render(<NativeSlider value={100} onChange={onChange} testID="s" />);
    fireA11y(screen.getByTestId("s"), "increment");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("range: each thumb is adjustable, named, and stops one step from the other thumb", () => {
    const onChange = vi.fn();
    render(<NativeRangeSlider value={[20, 30]} min={0} max={200} step={10} onChange={onChange} accessibilityLabel="Price" testID="r" />);
    const low = screen.getByTestId("r-thumb-low");
    const high = screen.getByTestId("r-thumb-high");
    expect(low.getAttribute("role")).toBe("adjustable");
    expect(low.getAttribute("aria-label")).toBe("Price, Minimum");
    expect(high.getAttribute("aria-label")).toBe("Price, Maximum");
    expect(high.getAttribute("aria-valuenow")).toBe("30");
    // One step apart already: the minimum can't move up onto the maximum, nor the maximum down.
    fireA11y(low, "increment");
    fireA11y(high, "decrement");
    expect(onChange).not.toHaveBeenCalled();
    expect(low.getAttribute("aria-valuemax")).toBe("20");
    expect(high.getAttribute("aria-valuemin")).toBe("30");
    fireA11y(high, "increment");
    expect(onChange).toHaveBeenLastCalledWith([20, 40]);
    onChange.mockClear();
    fireA11y(low, "decrement");
    expect(onChange).toHaveBeenLastCalledWith([10, 30]);
  });
});

describe("NativeRangeSlider thumbs", () => {
  it("each thumb is a 44pt touch target around the visible 24pt knob", () => {
    render(<NativeRangeSlider value={[10, 20]} onChange={() => {}} thumbClassName="border-info" testID="r" />);
    const low = screen.getByTestId("r-thumb-low");
    expect(low.className).toContain("h-11 w-11");
    const knob = low.firstElementChild as HTMLElement;
    expect(knob.className).toContain("h-6 w-6");
    expect(knob.className).toContain("border-info");
  });
});

describe("with gesture-handler (GenesisModules.gesture)", () => {
  /** A stand-in for gesture-handler: records each Pan's settings and callbacks, and drives a drag. */
  function fakeGesture() {
    type Pan = {
      settings: Record<string, unknown>;
      onStart?: (e: { translationX: number }) => void;
      onUpdate?: (e: { translationX: number }) => void;
    };
    const pans: Pan[] = [];
    const Gesture = {
      Pan() {
        const pan: Pan = { settings: {} };
        pans.push(pan);
        const builder: Record<string, (v: unknown) => unknown> = {};
        for (const key of ["activeOffsetX", "failOffsetY", "shouldCancelWhenOutside", "runOnJS"]) {
          builder[key] = (v) => {
            pan.settings[key] = v;
            return builder;
          };
        }
        builder["onStart"] = (cb) => {
          pan.onStart = cb as Pan["onStart"];
          return builder;
        };
        builder["onUpdate"] = (cb) => {
          pan.onUpdate = cb as Pan["onUpdate"];
          return builder;
        };
        return builder;
      },
    };
    const GestureDetector = ({ children }: { children: React.ReactNode }) => <div data-testid="gesture-detector">{children}</div>;
    const drag = (pan: Pan, moves: number[]) => {
      act(() => pan.onStart?.({ translationX: 0 }));
      for (const translationX of moves) act(() => pan.onUpdate?.({ translationX }));
    };
    return { modules: { gesture: { Gesture, GestureDetector } as never }, pans, drag };
  }

  it("drags through a native pan that takes a sideways touch early and leaves a vertical one to the page", () => {
    const { modules, pans, drag } = fakeGesture();
    const spy = vi.spyOn(PanResponder, "create");
    function Volume() {
      const [v, setV] = useState(60);
      return <NativeSlider value={v} onChange={setV} step={5} testID="s" />;
    }
    render(
      <GenesisModulesProvider modules={modules}>
        <Volume />
      </GenesisModulesProvider>
    );
    layout(screen.getByTestId("s"), 200);
    expect(screen.getAllByTestId("gesture-detector")).toHaveLength(1);
    expect(pans).toHaveLength(1);
    expect(pans[0]!.settings).toMatchObject({ activeOffsetX: [-4, 4], failOffsetY: [-12, 12], runOnJS: true });
    // Rightward, the way the stack's swipe back used to take: to the end.
    drag(pans[0]!, [20, 60, 100]);
    expect(screen.getByTestId("s").getAttribute("aria-valuenow")).toBe("100");
    drag(pans[0]!, [-40, -120]);
    expect(screen.getByTestId("s").getAttribute("aria-valuenow")).toBe("40");
    // One pan for its life: no new one per change.
    expect(pans).toHaveLength(1);
    spy.mockRestore();
  });

  it("range: each thumb is its own pan, dragged rightward the whole way", () => {
    const { modules, pans, drag } = fakeGesture();
    function Price() {
      const [v, setV] = useState<[number, number]>([40, 160]);
      return <NativeRangeSlider value={v} onChange={setV} min={0} max={200} step={10} testID="r" />;
    }
    render(
      <GenesisModulesProvider modules={modules}>
        <Price />
      </GenesisModulesProvider>
    );
    layout(screen.getByTestId("r"), 200);
    expect(pans).toHaveLength(2);
    drag(pans[1]!, [10, 40]);
    expect(screen.getByTestId("r-thumb-high").getAttribute("aria-valuenow")).toBe("200");
    drag(pans[0]!, [30, 80]);
    expect(screen.getByTestId("r-thumb-low").getAttribute("aria-valuenow")).toBe("120");
  });
});

describe("NativeRangeSlider: overlapping thumbs", () => {
  function Price({ initial }: { initial: [number, number] }) {
    const [v, setV] = useState<[number, number]>(initial);
    return <NativeRangeSlider value={v} onChange={setV} min={0} max={200} step={10} testID="r" />;
  }

  it("at the top, a left drag that lands on the maximum moves the minimum", () => {
    const { configs, drag, restore } = captureResponders();
    render(<Price initial={[190, 200]} />);
    layout(screen.getByTestId("r"), 300);
    const [, high] = configs as [Config, Config];
    drag(high, [-5, -30, -60]);
    expect(screen.getByTestId("r-thumb-low").getAttribute("aria-valuenow")).toBe("150");
    expect(screen.getByTestId("r-thumb-high").getAttribute("aria-valuenow")).toBe("200");
    restore();
  });

  it("at the bottom, a right drag that lands on the minimum moves the maximum", () => {
    const { configs, drag, restore } = captureResponders();
    render(<Price initial={[0, 10]} />);
    layout(screen.getByTestId("r"), 300);
    const [low] = configs as [Config, Config];
    drag(low, [5, 60]);
    expect(screen.getByTestId("r-thumb-high").getAttribute("aria-valuenow")).toBe("50");
    expect(screen.getByTestId("r-thumb-low").getAttribute("aria-valuenow")).toBe("0");
    restore();
  });

  it("a tiny first sample the wrong way doesn't lock the drag onto the wrong thumb", () => {
    const { configs, drag, restore } = captureResponders();
    render(<Price initial={[190, 200]} />);
    layout(screen.getByTestId("r"), 300);
    const [, high] = configs as [Config, Config];
    // Sub-point noise to the right first (the maximum can't go further), then a real drag left.
    drag(high, [0.4, -1, -30, -60]);
    expect(screen.getByTestId("r-thumb-low").getAttribute("aria-valuenow")).toBe("150");
    expect(screen.getByTestId("r-thumb-high").getAttribute("aria-valuenow")).toBe("200");
    restore();
  });

  it("met at the bottom, a left drag goes nowhere below the range", () => {
    const { configs, drag, restore } = captureResponders();
    render(<Price initial={[0, 0]} />);
    layout(screen.getByTestId("r"), 300);
    const [low] = configs as [Config, Config];
    drag(low, [-5, -30]);
    expect(screen.getByTestId("r-thumb-low").getAttribute("aria-valuenow")).toBe("0");
    expect(screen.getByTestId("r-thumb-high").getAttribute("aria-valuenow")).toBe("0");
    restore();
  });

  it("apart, the thumb touched moves, whichever way", () => {
    const { configs, drag, restore } = captureResponders();
    render(<Price initial={[40, 160]} />);
    layout(screen.getByTestId("r"), 300);
    const [, high] = configs as [Config, Config];
    drag(high, [-30]);
    expect(screen.getByTestId("r-thumb-high").getAttribute("aria-valuenow")).toBe("140");
    expect(screen.getByTestId("r-thumb-low").getAttribute("aria-valuenow")).toBe("40");
    restore();
  });
});
