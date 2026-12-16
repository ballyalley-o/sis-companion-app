import { warehouseIds, warehouseLabel } from "config/warehouse"
import { MicrosoftConnect } from "component/microsoft-sign-in"
import { useState } from "react"
import { Platform, ScrollView, View, useWindowDimensions } from "react-native"
import { Image } from "expo-image"
import * as ImagePicker from "expo-image-picker"
import { manipulateAsync, SaveFormat } from "expo-image-manipulator"
import { useRouter } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useQueryClient } from "@tanstack/react-query"
import { api, fileUrl, setToken, uploadPhoto } from "lib/api"
import { useApi, fmtDate } from "lib/hook"
import { accountRoles, assignmentFields, hasMaintenanceDepartment, hasPersonalRigs, roleLabel, useAuth } from "state/auth"
import { PATH } from "route/path"
import { Body, Button, Card, ErrorState, Field, H3, Header, Icon, Label, Loading, Row, Sheet, ChipRow, StatusPill, useToast } from "component/ui"
import { radius, spacing, useTheme } from "design/theme"

export default function Account() {
  const { colors } = useTheme()
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const toast = useToast()
  const qc = useQueryClient()
  const { user, refreshUser } = useAuth()
  const administrator = user?.role === "admin"
  const rig = useApi<any[]>(administrator ? "/rig-accounts" : null)
  const [emailOpen, setEmailOpen] = useState(false)
  const [newEmail, setNewEmail] = useState("")
  const [emailPassword, setEmailPassword] = useState("")
  const [editAccess, setEditAccess] = useState(false)
  const [accessRole, setAccessRole] = useState("admin")
  const [accessWarehouse, setAccessWarehouse] = useState("")
  const [accessRig, setAccessRig] = useState<string[]>([])
  const q = useApi<any>("/account")
  const [profileDraft, setProfileDraft] = useState<{ name: string; photo: string | null } | null>(null)
  const name = profileDraft?.name ?? q.data?.user.name ?? ""
  const photo = profileDraft ? profileDraft.photo : q.data?.user.photo_path || null
  const setName = (value: string) => setProfileDraft(previous => ({ name: value, photo: previous ? previous.photo : q.data?.user.photo_path || null }))
  const setPhoto = (value: string | null) => setProfileDraft(previous => ({ name: previous?.name ?? q.data?.user.name ?? "", photo: value }))
  const [busy, setBusy] = useState(false)
  const choosePhoto = async (capture = false) => {
    setBusy(true)
    try {
      // Browsers must open the picker directly from the tap, without awaiting permission first.
      if (capture && Platform.OS !== "web") {
        const permission = await ImagePicker.requestCameraPermissionsAsync()
        if (!permission.granted) return toast("Allow camera access in your device settings to take a profile photo", "info")
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.75 }
      const result = capture ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options)
      if (result.canceled || !result.assets?.[0]) return
      // iPhone photos may be HEIC; the upload API accepts JPEG, PNG or WebP.
      const image = await manipulateAsync(result.assets[0].uri, [{ resize: { width: 1024 } }], { compress: 0.8, format: SaveFormat.JPEG })
      setPhoto(await uploadPhoto(image.uri))
      toast("Photo ready. Select Save profile to keep it.")
    } catch (error) { toast(error instanceof Error ? error.message : "Could not upload photo", "error") }
    finally { setBusy(false) }
  }
  const save = async () => {
    setBusy(true)
    try {
      await api("/account", { method: "PATCH", body: { name: name.trim(), photo_path: photo } })
      await refreshUser()
      await qc.invalidateQueries()
      setProfileDraft(null)
      toast("Profile updated")
    } catch (error) { toast(error instanceof Error ? error.message : "Could not save profile", "error") }
    finally { setBusy(false) }
  }
  const openAccess = () => {
    setAccessRole(q.data.user.role)
    setAccessWarehouse(q.data.user.warehouse_id || "")
    setAccessRig(q.data.user.rig_ids?.length ? q.data.user.rig_ids : q.data.user.rig_id ? [q.data.user.rig_id] : [])
    setEditAccess(true)
  }
  const saveAccess = async () => {
    setBusy(true)
    try {
      const result = await api<{ access_token?: string }>(`/users/${user?.id}/assignment`, { method: "PATCH", body: { role: accessRole, warehouse_id: accessWarehouse || null, ...assignmentFields(accessRole, accessRig) } })
      if (result.access_token) await setToken(result.access_token)
      await refreshUser()
      setEditAccess(false)
      await qc.invalidateQueries()
      toast("Account details updated")
    } catch (error) { toast(error instanceof Error ? error.message : "Could not update account", "error") }
    finally { setBusy(false) }
  }
  const saveEmail = async () => {
    setBusy(true)
    try {
      const result = await api<{ access_token: string }>("/account/email", { method: "POST", body: { email: newEmail.trim(), current_password: emailPassword } })
      await setToken(result.access_token)
      await refreshUser()
      await qc.invalidateQueries()
      setEmailOpen(false)
      setEmailPassword("")
      toast("Email updated. Use the new email for password sign-in. Other sessions were signed out.")
    } catch (error) { toast(error instanceof Error ? error.message : "Could not update email", "error") }
    finally { setBusy(false) }
  }
  const d = q.data
  return <View style={{ flex: 1, backgroundColor: colors.surface }}>
    <Header title="My account" subtitle="Profile & access" />
    {q.isLoading ? <Loading /> : q.isError ? <ErrorState message={q.error.message} onRetry={q.refetch} /> : d && <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: width >= 900 ? spacing.xxl : spacing.lg, paddingBottom: insets.bottom + spacing.xxl, width: "100%", maxWidth: 1240, alignSelf: "center", gap: spacing.xl }}>
      <View style={{ flexDirection: width >= 900 ? "row" : "column", gap: spacing.xl }}>
        <Card style={{ flex: width >= 900 ? 1 : undefined, minWidth: 0, gap: spacing.xl, padding: spacing.xl }}>
          <H3>Profile</H3>
          {photo ? <Image source={{ uri: fileUrl(photo) }} accessibilityLabel="Your profile photo" style={{ width: 112, height: 112, borderRadius: radius.md }} /> : <Icon name="account-circle" size={96} color={colors.muted} />}
          <Row style={{ flexWrap: "wrap" }}>
            <Button title={photo ? "Change photo" : "Upload photo"} variant="secondary" onPress={() => choosePhoto()} disabled={busy} />
            <Button title="Take photo" icon="camera" variant="secondary" onPress={() => choosePhoto(true)} disabled={busy} />
            {photo && <Button title="Remove photo" variant="ghost" onPress={() => setPhoto(null)} disabled={busy} />}
          </Row>
          <Field label="Full name" value={name} onChangeText={setName} maxLength={100} />
          <Body>Choose your picture and update your name, then save your profile.</Body>
          <Button title="Save profile" onPress={save} loading={busy} disabled={!name.trim()} />
        </Card>
        <View style={{ flex: width >= 900 ? 1 : undefined, minWidth: 0, gap: spacing.xl }}>
          <Card style={{ gap: spacing.xl, padding: spacing.xl }}>
            <H3>Account details</H3>
            <View style={{ gap: spacing.sm }}><Label>Email</Label><Body>{d.user.email}</Body></View>
            {administrator && <Button title="Change my email" variant="secondary" onPress={() => { setNewEmail(d.user.email); setEmailPassword(""); setEmailOpen(true) }} />}
            <View style={{ gap: spacing.md }}><H3>Microsoft sign-in</H3><MicrosoftConnect connected={Boolean(d.user.microsoft_linked)} /></View>
            <View style={{ gap: spacing.sm }}><Label>Role</Label><Body>{roleLabel(d.user.role)}</Body></View>
            <View style={{ gap: spacing.sm }}><Label>Status</Label><StatusPill status={d.user.active ? "available" : "cancelled"} label={d.user.active ? "Active" : "Inactive"} /></View>
            <View style={{ gap: spacing.sm }}><Label>Home warehouse</Label><Body>{d.user.warehouse_id || "All warehouses"}</Body></View>
            <View style={{ gap: spacing.sm }}><Label>Member since</Label><Body>{fmtDate(d.user.created_at)}</Body></View>
            {administrator && <Button title="Edit account details" variant="secondary" onPress={openAccess} />}
            <Button title="Update password" variant="secondary" onPress={() => router.push(PATH.ACCOUNT_PASSWORD)} />
          </Card>
          {hasPersonalRigs(d.user.role) && <Card style={{ gap: spacing.xl, padding: spacing.xl }}>
            <H3>{d.user.role === "senior_driller" ? "My rigs" : "My rig"}</H3>
            {(d.rigs || (d.rig ? [d.rig] : [])).map((assigned: any) => <View key={assigned.id} style={{ gap: spacing.sm }}><Body>{assigned.number}</Body><Label>{assigned.base_area || "Base area not recorded"}</Label><Label>Senior drilling manager</Label><Body>{assigned.supervisor?.name || d.supervisor?.name || "Not assigned"}</Body><Button title="View rig account" onPress={() => router.push({ pathname: PATH.RIG_DETAIL, params: { id: assigned.id } })} /></View>)}
            {!(d.rigs?.length || d.rig) && <Body>Ask an administrator to assign your rig.</Body>}
          </Card>}
          {hasMaintenanceDepartment(d.user.role) && <Card><H3>Department</H3><Body>Maintenance</Body></Card>}
          {!hasPersonalRigs(d.user.role) && !hasMaintenanceDepartment(d.user.role) && <Button title="View rig accounts" onPress={() => router.push(PATH.RIG_ACCOUNT)} />}
        </View>
      </View>
    </ScrollView>}
    <Sheet visible={emailOpen} onClose={() => { if (!busy) { setEmailOpen(false); setEmailPassword("") } }}>
      <H3>Change my email</H3>
      <Field label="New email" value={newEmail} onChangeText={setNewEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" maxLength={254} />
      <Field label="Current password" value={emailPassword} onChangeText={setEmailPassword} secureTextEntry autoComplete="current-password" />
      <Body>This changes your SIS password sign-in email and signs out other sessions. It does not rename your Microsoft work account or change the Microsoft account already linked to SIS.</Body>
      <Button title="Save new email" loading={busy} disabled={!newEmail.trim() || !emailPassword} onPress={saveEmail} />
    </Sheet>
    <Sheet visible={editAccess} onClose={() => { if (!busy) setEditAccess(false) }}>
      <H3>Edit account details</H3>
      <Label>Role</Label>
      <ChipRow testIDPrefix="account-role" value={accessRole} onChange={value => { setAccessRole(value); setAccessRig([]) }} options={accountRoles.map(value => ({ value, label: roleLabel(value) }))} />
      <Label>Home warehouse</Label>
      <ChipRow testIDPrefix="account-warehouse" value={accessWarehouse} onChange={value => { setAccessWarehouse(value); setAccessRig([]) }} options={[...(["admin", "general_manager", "administrator_2"].includes(accessRole) ? [""] : []), ...warehouseIds].map(value => ({ value, label: warehouseLabel(value) || "All warehouses" }))} />
      {hasPersonalRigs(accessRole) && <Label>{accessRole === "senior_driller" ? "Assigned rigs" : "Assigned rig"}</Label>}
      {hasMaintenanceDepartment(accessRole) && <Body>Department: Maintenance</Body>}
      {hasPersonalRigs(accessRole) && (rig.isError ? <ErrorState message={rig.error.message} onRetry={rig.refetch} /> : <Row style={{ flexWrap: "wrap" }}>{(rig.data || []).filter(r => r.warehouse_id === accessWarehouse).map(r => <Button key={r.id} title={r.number} variant={accessRig.includes(r.id) ? "primary" : "secondary"} onPress={() => setAccessRig(accessRig.includes(r.id) ? accessRig.filter(id => id !== r.id) : accessRole === "driller" ? [r.id] : [...accessRig, r.id])} />)}</Row>)}
      <Body>Use Change my email to update your own email with password confirmation. Member-since is read-only. Another administrator must change your own administrator privileges or deactivate your account.</Body>
      <Button title="Save account details" loading={busy} onPress={saveAccess} />
    </Sheet>
  </View>
}
