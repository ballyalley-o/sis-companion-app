import { motion } from "design/theme"
import { useEffect, useState } from "react"
import { AccessibilityInfo, Animated, Easing, Platform } from "react-native"

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() =>
    Platform.OS === "web" && typeof window !== "undefined"
      ? !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      : true
  )
  useEffect(() => {
    let active = true
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced)
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active) setReduced(value)
      })
      .catch(() => {})
    return () => {
      active = false
      subscription.remove()
    }
  }, [])
  return reduced
}

export function transition(progress: Animated.Value, visible: boolean, reduced: boolean) {
  return Animated.timing(progress, {
    toValue: visible ? 1 : 0,
    duration: reduced ? 0 : visible ? motion.enter : motion.exit,
    easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.quad),
    useNativeDriver: Platform.OS !== "web",
  })
}

export function usePanelMotion(visible: boolean) {
  const reduced = useReducedMotion()
  const [progress] = useState(() => new Animated.Value(0))
  const [mounted, setMounted] = useState(visible)
  useEffect(() => {
    if (!visible && !mounted) return
    if (visible && !mounted) {
      setMounted(true)
      return
    }
    const animation = transition(progress, visible, reduced)
    animation.start(({ finished }) => {
      if (finished && !visible) setMounted(false)
    })
    return () => animation.stop()
  }, [mounted, visible, progress, reduced])
  return { mounted, progress }
}
