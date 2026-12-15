const assert = require("node:assert/strict")
const React = require("react")
const { source } = require("./support/source.cjs")
let state = [],
  cursor = 0,
  changed,
  permission = true,
  cancel = false,
  uploads = 0,
  captures = 0,
  notices = []
const react = {
  useState(initial) {
    const i = cursor++
    if (!(i in state)) state[i] = initial
    return [state[i], (value) => (state[i] = value)]
  },
}
const { ReferencePhoto } = source("src/feature/equipment/component/reference-photo.tsx", {
  react,
  "react-native": {
    Platform: { OS: "ios" },
    Pressable: "Pressable",
    ScrollView: "ScrollView",
    View: "View",
  },
  "expo-image": { Image: "Image" },
  "expo-image-picker": {
    requestCameraPermissionsAsync: async () => ({ granted: permission }),
    launchCameraAsync: async () => {
      captures++
      return { canceled: cancel, assets: [{ uri: "camera.jpg" }] }
    },
    launchImageLibraryAsync: async () => ({ canceled: cancel, assets: [{ uri: "library.jpg" }] }),
  },
  "lib/api": {
    fileUrl: (path) => "/api/files/" + path,
    uploadPhoto: async (uri) => {
      uploads++
      return "stored/" + uri
    },
  },
  "component/ui": {
    Body: "Body",
    Button: "Button",
    H3: "H3",
    Label: "Label",
    Row: "Row",
    Sheet: "Sheet",
    useToast: () => (message) => notices.push(message),
  },
  "design/theme": { spacing: {}, useTheme: () => ({ colors: {} }) },
})
function nodes(node) {
  return Array.isArray(node)
    ? node.flatMap(nodes)
    : React.isValidElement(node)
      ? [node, ...nodes(node.props.children)]
      : []
}
function render(paths = []) {
  cursor = 0
  return nodes(
    ReferencePhoto({
      purpose: "storage",
      paths,
      onChange: (value) => {
        changed = value
      },
    }),
  )
}
const settle = () => new Promise((resolve) => setImmediate(resolve))
;(async () => {
  let tree = render()
  tree.find((n) => n.props.title === "Take photo").props.onPress()
  await settle()
  assert.deepEqual(Array.from(changed), ["stored/camera.jpg"])
  assert.equal(captures, 1)
  tree = render(changed)
  tree.find((n) => n.props.testID === "storage-reference-upload").props.onPress()
  await settle()
  assert.deepEqual(Array.from(changed), ["stored/camera.jpg", "stored/library.jpg"])
  tree = render(changed)
  assert.equal(tree.filter((n) => n.props.testID?.startsWith("storage-reference-photo-")).length, 2)
  const before = uploads
  cancel = true
  tree.find((n) => n.props.title === "Take photo").props.onPress()
  await settle()
  assert.equal(uploads, before)
  cancel = false
  permission = false
  tree = render(changed)
  tree.find((n) => n.props.title === "Take photo").props.onPress()
  await settle()
  assert.equal(uploads, before)
  assert(notices.some((message) => message.includes("Allow camera")))
  console.log(
    "Storage photos support camera and library uploads, retain previews, preserve cancellation and handle denied camera access.",
  )
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
