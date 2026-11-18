import React, { useState, useEffect } from 'react'
import {
  Mail,
  Send,
  Key,
  Shield,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Copy,
  Check,
  ExternalLink,
  Terminal,
  FileCode,
  Sliders,
  Layers,
  HelpCircle,
  User,
  Plus,
  Info,
  LogOut,
  Clock,
  Sparkles
} from 'lucide-react'
import { CodeViewer } from '@/components/CodeViewer'

interface StudentSession {
  studentId: string
  fullName: string
  projectTitle: string
  department: string
  token: string
  password?: string
}

interface MailGatewayWorkspaceProps {
  session?: StudentSession | null
  baseDomain?: string
  resolvedTheme?: 'light' | 'dark'
}

type SubTab = 'overview' | 'sandbox' | 'code' | 'architecture'
type CodeLang = 'esp32-rest' | 'esp32-smtp' | 'python-requests' | 'python-smtp' | 'nodejs' | 'curl'

interface UserLimits {
  perHour: number
  perDay: number
  perMonth: number
  maxRecipients: number
  maxMessageBytes: number
  maxKeys: number
  ratePerMinute: number
}

interface UserProfile {
  id: string
  username: string
  displayName: string
  email: string
  role: 'admin' | 'user'
  status: 'active' | 'pending' | 'suspended'
  purpose?: string
}

interface SenderIdentity {
  id: string
  address: string
  status: 'active' | 'pending' | 'rejected'
  purpose?: string
}

const MAIL_API_BASE = 'https://mail.techwork.in.th'

export const MailGatewayWorkspace: React.FC<MailGatewayWorkspaceProps> = ({
  session,
  baseDomain = 'techwork.in.th',
  resolvedTheme = 'dark'
}) => {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('overview')
  const [selectedCodeLang, setSelectedCodeLang] = useState<CodeLang>('esp32-rest')

  // Auth State
  const [mailToken, setMailToken] = useState<string>(() => {
    return localStorage.getItem('lbtech_mail_token') || ''
  })
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null)
  const [userLimits, setUserLimits] = useState<UserLimits | null>(null)
  const [identities, setIdentities] = useState<SenderIdentity[]>([])
  const [usageToday, setUsageToday] = useState<{ messages: number; recipients: number }>({ messages: 0, recipients: 0 })
  const [loadingAuth, setLoadingAuth] = useState<boolean>(false)
  const [authError, setAuthError] = useState<string>('')

  // Login & Register Form State
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'token'>('login')
  const [loginIdentifier, setLoginIdentifier] = useState(session?.studentId || '')
  const [loginPassword, setLoginPassword] = useState('')
  const [regUsername, setRegUsername] = useState(session?.studentId || '')
  const [regDisplayName, setRegDisplayName] = useState(session?.fullName || '')
  const [regEmail, setRegEmail] = useState(session?.studentId ? `${session.studentId}@techwork.in.th` : '')
  const [regPassword, setRegPassword] = useState('')
  const [regPurpose, setRegPurpose] = useState(session?.projectTitle ? `สำหรับโครงงาน ${session.projectTitle} แผนกวิชาเทคโนโลยีคอมพิวเตอร์` : 'ใช้สำหรับการส่งแจ้งเตือนระบบ IoT และเซิร์ฟเวอร์โครงงาน')
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false)

  // Sender Reservation Modal State
  const [showReserveModal, setShowReserveModal] = useState(false)
  const [reservePrefix, setReservePrefix] = useState('')
  const [reserveDomain, setReserveDomain] = useState<'techwork.in.th' | 'mail.techwork.in.th'>('techwork.in.th')
  const [reservePurpose, setReservePurpose] = useState('')
  const [reserveLoading, setReserveLoading] = useState(false)
  const [reserveError, setReserveError] = useState('')
  const [reserveSuccess, setReserveSuccess] = useState('')

  // Test Mail Sandbox State
  const [sendFrom, setSendFrom] = useState<string>('')
  const [sendTo, setSendTo] = useState<string>('')
  const [sendSubject, setSendSubject] = useState<string>('ทดสอบการส่งอีเมลผ่าน LBtech Mail Gateway')
  const [sendBody, setSendBody] = useState<string>(
    'สวัสดีครับ/ค่ะ,\n\nนี่คืออีเมลทดสอบที่ส่งผ่านระบบ LBtech Mail Gateway & SMTP บนโดเมน techwork.in.th\nส่งผ่าน Egress IP 82.26.104.212 พร้อมลายมือชื่อดิจิทัล DKIM 2048-bit และผ่านการตรวจสอบ SPF ครบถ้วน\n\nแผนกวิชาเทคโนโลยีคอมพิวเตอร์ วิทยาลัยเทคนิคลพบุรี'
  )
  const [isHtmlBody, setIsHtmlBody] = useState<boolean>(false)
  const [isSending, setIsSending] = useState<boolean>(false)
  const [sendResult, setSendResult] = useState<{
    success: boolean
    message: string
    messageId?: string
    status?: string
    latencyMs?: number
  } | null>(null)

  // Copy status
  const [copiedKey, setCopiedKey] = useState(false)

  // Fetch /v1/auth/me when token changes
  const fetchUserProfile = async (tokenToUse: string) => {
    if (!tokenToUse) {
      setUserProfile(null)
      setUserLimits(null)
      setIdentities([])
      return
    }

    setLoadingAuth(true)
    setAuthError('')
    try {
      // First try via local backend proxy
      let res = await fetch('/api/mail/me', {
        headers: { Authorization: `Bearer ${tokenToUse}` }
      })

      // If backend proxy fails, fallback to direct API
      if (!res.ok && res.status !== 401) {
        res = await fetch(`${MAIL_API_BASE}/v1/auth/me`, {
          headers: { Authorization: `Bearer ${tokenToUse}` }
        })
      }

      const data = await res.json()
      if (res.ok && data.user) {
        setUserProfile(data.user)
        setUserLimits(data.limits || null)
        setUsageToday(data.usageToday || { messages: 0, recipients: 0 })
        const activeIds = data.identities || []
        setIdentities(activeIds)
        if (activeIds.length > 0 && !sendFrom) {
          setSendFrom(activeIds[0].address)
        } else if (!sendFrom) {
          setSendFrom(`${data.user.username}@techwork.in.th`)
        }
      } else {
        setAuthError(data.error?.message || 'Token ไม่ถูกต้องหรือหมดอายุ')
        localStorage.removeItem('lbtech_mail_token')
        setUserProfile(null)
      }
    } catch (err: any) {
      setAuthError('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ Mail Gateway ได้')
    } finally {
      setLoadingAuth(false)
    }
  }

  useEffect(() => {
    if (mailToken) {
      fetchUserProfile(mailToken)
    }
  }, [mailToken])

  // Login Action
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthError('')
    setIsSubmittingAuth(true)

    try {
      const res = await fetch('/api/mail/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: loginIdentifier.trim(),
          password: loginPassword
        })
      })

      const data = await res.json()
      if (res.ok && data.token) {
        setMailToken(data.token)
        localStorage.setItem('lbtech_mail_token', data.token)
        setUserProfile(data.user)
      } else {
        setAuthError(data.error?.message || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง')
      }
    } catch {
      setAuthError('เกิดข้อผิดพลาดในการเชื่อมต่อกับเซิร์ฟเวอร์')
    } finally {
      setIsSubmittingAuth(false)
    }
  }

  // Register Action
  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthError('')
    setIsSubmittingAuth(true)

    try {
      const res = await fetch('/api/mail/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: regUsername.trim(),
          displayName: regDisplayName.trim(),
          email: regEmail.trim(),
          password: regPassword,
          purpose: regPurpose.trim()
        })
      })

      const data = await res.json()
      if (res.ok && data.token) {
        setMailToken(data.token)
        localStorage.setItem('lbtech_mail_token', data.token)
        setUserProfile(data.user)
      } else {
        setAuthError(data.error?.message || 'สมัครสมาชิกไม่สำเร็จ กรุณาตรวจสอบข้อมูล')
      }
    } catch {
      setAuthError('เกิดข้อผิดพลาดในการเชื่อมต่อกับเซิร์ฟเวอร์')
    } finally {
      setIsSubmittingAuth(false)
    }
  }

  // Save manual token
  const handleSaveToken = (tokenInput: string) => {
    const clean = tokenInput.trim()
    if (!clean) return
    setMailToken(clean)
    localStorage.setItem('lbtech_mail_token', clean)
  }

  // Logout Action
  const handleLogout = () => {
    setMailToken('')
    localStorage.removeItem('lbtech_mail_token')
    setUserProfile(null)
    setUserLimits(null)
    setIdentities([])
  }

  // Reserve Sender Identity
  const handleReserveIdentity = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!reservePrefix.trim()) return

    setReserveError('')
    setReserveSuccess('')
    setReserveLoading(true)

    try {
      const res = await fetch('/api/mail/identities/reserve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${mailToken}`
        },
        body: JSON.stringify({
          prefix: reservePrefix.trim().toLowerCase(),
          domain: reserveDomain,
          purpose: reservePurpose.trim() || 'ใช้งานในโครงงาน IoT'
        })
      })

      const data = await res.json()
      if (res.ok && data.success) {
        setReserveSuccess(`จองชื่อผู้ส่งสำเร็จ: ${data.identity?.address || reservePrefix + '@' + reserveDomain}`)
        setShowReserveModal(false)
        setReservePrefix('')
        setReservePurpose('')
        fetchUserProfile(mailToken)
      } else {
        setReserveError(data.error?.message || 'ไม่สามารถขอจองชื่อผู้ส่งได้')
      }
    } catch {
      setReserveError('เกิดข้อผิดพลาดในการส่งคำขอ')
    } finally {
      setReserveLoading(false)
    }
  }

  // Send Test Email
  const handleSendTestMail = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!sendTo.trim()) {
      setSendResult({ success: false, message: 'กรุณาระบุอีเมลผู้รับ' })
      return
    }

    if (!mailToken) {
      setSendResult({
        success: false,
        message: 'กรุณาเข้าสู่ระบบหรือระบุ Bearer Token ในแท็บ "ภาพรวมและบัญชี" ก่อนส่ง'
      })
      return
    }

    setIsSending(true)
    setSendResult(null)
    const startTime = Date.now()

    try {
      const fromAddress = sendFrom.trim() || (userProfile ? `${userProfile.username}@techwork.in.th` : `noreply@techwork.in.th`)

      const payload: any = {
        from: fromAddress,
        to: [sendTo.trim()],
        subject: sendSubject.trim(),
        text: sendBody
      }

      if (isHtmlBody) {
        payload.html = sendBody
      }

      const res = await fetch('/api/mail/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${mailToken}`
        },
        body: JSON.stringify(payload)
      })

      const data = await res.json()
      const latency = Date.now() - startTime

      if (res.ok && (data.id || data.success)) {
        setSendResult({
          success: true,
          message: 'อีเมลถูกส่งเข้าสู่คิวจัดส่งเรียบร้อยแล้ว (Queued for Delivery)',
          messageId: data.id || data.messageId,
          status: data.status || 'queued',
          latencyMs: latency
        })
        fetchUserProfile(mailToken)
      } else {
        setSendResult({
          success: false,
          message: data.error?.message || 'ส่งอีเมลไม่สำเร็จ กรุณาตรวจสอบสิทธิ์ผู้ส่งหรือโควตา'
        })
      }
    } catch {
      setSendResult({
        success: false,
        message: 'ไม่สามารถติดต่อเซิร์ฟเวอร์ Mail Gateway เพื่อส่งอีเมลได้'
      })
    } finally {
      setIsSending(false)
    }
  }

  // Template Click
  const applyTemplate = (type: 'temp_alert' | 'daily_report' | 'motion_alert') => {
    if (type === 'temp_alert') {
      setSendSubject('🚨 [แจ้งเตือนด่วน] อุณหภูมิห้องแล็บสูงเกินกำหนด 38.5 °C')
      setSendBody(
        `🚨 ระบบตรวจพบค่าอุณหภูมิผิดปกติ!\n\n` +
        `• อุปกรณ์ตรวจวัด: ESP32-Sensor-Rack-01\n` +
        `• พิกัด: ห้องปฏิบัติการระบบเครือข่าย แผนกเทคโนโลยีคอมพิวเตอร์\n` +
        `• อุณหภูมิปัจจุบัน: 38.5 °C (เกณฑ์วิกฤต: > 35.0 °C)\n` +
        `• ความชื้นสัมพัทธ์: 78.2 %\n` +
        `• เวลาที่ตรวจพบ: ${new Date().toLocaleString('th-TH')}\n\n` +
        `กรุณาตรวจสอบระบบปรับอากาศหรือจุดระบายความร้อนโดยด่วนครับ`
      )
    } else if (type === 'daily_report') {
      setSendSubject('📊 [รายงานสถานะ] สรุปการทำงานอุปกรณ์ IoT ประจำวัน')
      setSendBody(
        `📊 สรุปรายงานสถานะระบบ IoT ประจำวัน\n\n` +
        `• จำนวนอุปกรณ์ออนไลน์: 12 / 12 เครื่อง (100%)\n` +
        `• ข้อมูล Telemetry ที่บันทึก: 14,240 รายการ (InfluxDB)\n` +
        `• สถานะฐานข้อมูล MySQL/PostgreSQL: ปกติ (Latency < 2ms)\n` +
        `• ส่งจากโหนด: NodeMCU-Gateway-Main\n` +
        `• วันที่ออกรายงาน: ${new Date().toLocaleDateString('th-TH')}`
      )
    } else if (type === 'motion_alert') {
      setSendSubject('🔔 [ระบบความปลอดภัย] ตรวจพบการเคลื่อนไหวในพื้นที่ควบคุม')
      setSendBody(
        `🔔 ระบบความปลอดภัยแจ้งเตือน!\n\n` +
        `• เซนเซอร์ตรวจจับ: PIR-Motion-Gate-B\n` +
        `• สถานะ: ตรวจพบบุคคลนอกเวลาทำการ\n` +
        `• เวลาบันทึกภาพ: ${new Date().toLocaleTimeString('th-TH')} น.\n` +
        `• ดูภาพสดได้ที่: https://${session?.studentId || 'demo'}.${baseDomain}/camera`
      )
    }
  }

  // Active user token or placeholder
  const effectiveToken = mailToken || (session?.token ? `lbta_sample_${session.studentId}` : 'lbta_your_api_token_here')
  const effectiveSender = sendFrom || (userProfile?.username ? `${userProfile.username}@techwork.in.th` : `${session?.studentId || 'sensor'}@techwork.in.th`)

  // Generated Code Examples
  const codeExamples: Record<CodeLang, { title: string; lang: string; code: string }> = {
    'esp32-rest': {
      title: 'ESP32 (Arduino C++) — REST API HTTP POST (ง่ายและเสถียรที่สุด)',
      lang: 'cpp',
      code: `// =========================================================================
// ESP32 Email Alert via LBtech Mail Gateway REST API (Port 443 HTTPS)
// ไม่ต้องใช้ไลบรารีเมลขนาดใหญ่ ใช้เพียง HTTPClient + WiFiClientSecure
// =========================================================================
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>

const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";

// ข้อมูลการเชื่อมต่อ Mail Gateway
const char* mailApiUrl = "https://mail.techwork.in.th/v1/send";
const char* mailToken = "${effectiveToken}";
const char* fromEmail = "${effectiveSender}";

void sendEmailAlert(String toEmail, String subject, String messageText) {
  if (WiFi.status() != WL_CONNECTED) return;

  WiFiClientSecure client;
  client.setInsecure(); // ละเว้นการตรวจสอบรูท CA เพื่อประหยัด RAM บน ESP32

  HTTPClient http;
  if (http.begin(client, mailApiUrl)) {
    http.addHeader("Content-Type", "application/json");
    http.addHeader("Authorization", String("Bearer ") + mailToken);

    // สร้าง JSON Payload
    String jsonPayload = "{\\"from\\":\\"" + String(fromEmail) + "\\"," +
                         "\\"to\\":[\\"" + toEmail + "\\"]," +
                         "\\"subject\\":\\"" + subject + "\\"," +
                         "\\"text\\":\\"" + messageText + "\\"}";

    int httpCode = http.POST(jsonPayload);
    if (httpCode > 0) {
      Serial.printf("[Mail] ส่งสำเร็จ รหัสตอบกลับ: %d\\n", httpCode);
      String response = http.getString();
      Serial.println(response);
    } else {
      Serial.printf("[Mail] ส่งล้มเหลว ข้อผิดพลาด: %s\\n", http.errorToString(httpCode).c_str());
    }
    http.end();
  }
}

void setup() {
  Serial.begin(115200);
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\\nWiFi เชื่อมต่อสำเร็จ!");

  // ทดสอบส่งอีเมลแจ้งเตือน
  sendEmailAlert("teacher@lbtech.ac.th", "🚨 แจ้งเตือนอุณหภูมิสูง", "ตรวจพบอุณหภูมิ 38.5 C บนบอร์ด ESP32");
}

void loop() {
  // ใส่ตรรกะอ่านเซนเซอร์และเงื่อนไขส่งเมลที่นี่
  delay(10000);
}`
    },
    'esp32-smtp': {
      title: 'ESP32 (Arduino C++) — SMTP Submission Port 465 SSL/TLS',
      lang: 'cpp',
      code: `// =========================================================================
// ESP32 Email via Native SMTP (ESP-Mail-Client)
// ติดตั้งไลบรารี: "ESP Mail Client" โดย Mobizt ผ่าน Arduino Library Manager
// =========================================================================
#include <WiFi.h>
#include <ESP_Mail_Client.h>

#define SMTP_HOST "mail.techwork.in.th"
#define SMTP_PORT 465 // SSL/TLS พอร์ต 465

#define AUTHOR_EMAIL "${effectiveSender}"
#define AUTHOR_PASSWORD "${effectiveToken}" // ใช้ Bearer Token หรือ Password เป็นรหัสผ่าน

SMTPSession smtp;

void setup() {
  Serial.begin(115200);
  WiFi.begin("WIFI_SSID", "WIFI_PASSWORD");
  while (WiFi.status() != WL_CONNECTED) { delay(300); }

  Session_Config config;
  config.server.host_name = SMTP_HOST;
  config.server.port = SMTP_PORT;
  config.login.email = AUTHOR_EMAIL;
  config.login.password = AUTHOR_PASSWORD;
  config.login.user_domain = "techwork.in.th";

  SMTP_Message message;
  message.sender.name = "ESP32 IoT Node";
  message.sender.email = AUTHOR_EMAIL;
  message.subject = "🚨 แจ้งเตือนเซนเซอร์ผิดปกติ";
  message.addRecipient("ผู้รับ", "recipient@example.com");
  message.text.content = "ตรวจพบค่าก๊าซรั่วไหลเกินกำหนด ส่งจากบอร์ด ESP32 ประจำจุด";

  smtp.connect(&config);
  if (!MailClient.sendMail(&smtp, &message)) {
    Serial.println("ส่งเมลล้มเหลว: " + smtp.errorReason());
  } else {
    Serial.println("ส่งอีเมลผ่าน SMTP พอร์ต 465 สำเร็จ!");
  }
}

void loop() {}`
    },
    'python-requests': {
      title: 'Python (Raspberry Pi / MicroPython) — REST API (สั้นเพียง 5 บรรทัด)',
      lang: 'python',
      code: `# =========================================================================
# ส่งอีเมลผ่าน LBtech Mail Gateway REST API ด้วยภาษา Python
# ติดตั้งไลบรารี: pip install requests
# =========================================================================
import requests

MAIL_API_URL = "https://mail.techwork.in.th/v1/send"
MAIL_TOKEN = "${effectiveToken}"

def send_mail(to_email, subject, body_text):
    headers = {
        "Authorization": f"Bearer {MAIL_TOKEN}",
        "Content-Type": "application/json"
    }
    payload = {
        "from": "${effectiveSender}",
        "to": [to_email],
        "subject": subject,
        "text": body_text
    }
    
    resp = requests.post(MAIL_API_URL, json=payload, headers=headers, timeout=10)
    print("HTTP Status:", resp.status_code)
    print("Response JSON:", resp.json())
    return resp.ok

if __name__ == "__main__":
    send_mail(
        to_email="recipient@example.com",
        subject="🚨 แจ้งเตือนเซนเซอร์ IoT จาก Raspberry Pi",
        body_text="ระบบตรวจพบความชื้นในดินต่ำกว่า 20% เริ่มการรดน้ำอัตโนมัติ"
    )`
    },
    'python-smtp': {
      title: 'Python — smtplib มาตรฐาน (ไม่ต้องลงไลบรารีเพิ่ม)',
      lang: 'python',
      code: `# =========================================================================
# ส่งอีเมลผ่าน Native SMTP ด้วย smtplib มาตรฐานที่มีมาพร้อมกับ Python
# รองรับทั้งพอร์ต 587 (STARTTLS) และพอร์ต 465 (SMTPS)
# =========================================================================
import smtplib
import ssl
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

SMTP_SERVER = "mail.techwork.in.th"
SMTP_PORT = 465  # หรือใช้ 587 ร่วมกับ server.starttls()
USERNAME = "${effectiveSender}"
PASSWORD = "${effectiveToken}"  # รองรับทั้ง Bearer Token และรหัสผ่านบัญชี

msg = MIMEMultipart()
msg['From'] = USERNAME
msg['To'] = "recipient@example.com"
msg['Subject'] = "📊 รายงานสรุปสถานะเซิร์ฟเวอร์ประจำวัน"

body = "เซิร์ฟเวอร์ Cloud Container บนระบบ LBtech ทำงานปกติ CPU Load 12%"
msg.attach(MIMEText(body, 'plain', 'utf-8'))

context = ssl.create_default_context()
with smtplib.SMTP_SSL(SMTP_SERVER, SMTP_PORT, context=context) as server:
    server.login(USERNAME, PASSWORD)
    server.sendmail(USERNAME, ["recipient@example.com"], msg.as_string())
    print("ส่งอีเมลสำเร็จผ่าน SMTP SSL เรียบร้อยแล้ว!")`
    },
    'nodejs': {
      title: 'Node.js (Backend & Next.js) — Nodemailer หรือ Fetch',
      lang: 'javascript',
      code: `// =========================================================================
// วิธีที่ 1: ใช้ Native fetch() ส่งผ่าน REST API
// =========================================================================
async function sendAlertEmail() {
  const res = await fetch('https://mail.techwork.in.th/v1/send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ${effectiveToken}'
    },
    body: JSON.stringify({
      from: '${effectiveSender}',
      to: ['recipient@example.com'],
      subject: '🔔 แจ้งเตือนการเข้าสู่ระบบใหม่',
      html: '<h3>ตรวจพบการเข้าสู่ระบบ</h3><p>เวลา: ' + new Date().toLocaleString() + '</p>'
    })
  });
  const data = await res.json();
  console.log('Result:', data);
}

// =========================================================================
// วิธีที่ 2: ใช้ไลบรารี nodemailer เชื่อมต่อ SMTP พอร์ต 587 / 465
// =========================================================================
import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
  host: 'mail.techwork.in.th',
  port: 465,
  secure: true, // true สำหรับพอร์ต 465, false สำหรับพอร์ต 587
  auth: {
    user: '${effectiveSender}',
    pass: '${effectiveToken}'
  }
});

await transporter.sendMail({
  from: '"LBtech IoT" <${effectiveSender}>',
  to: 'recipient@example.com',
  subject: 'ทดสอบส่งจาก Node.js',
  text: 'ส่งสำเร็จผ่าน SMTP เกตเวย์กลาง'
});`
    },
    'curl': {
      title: 'cURL (Linux Terminal & Shell Script) — บรรทัดเดียวพร้อมรัน',
      lang: 'shell',
      code: `# =========================================================================
# คำสั่ง cURL บรรทัดเดียวสำหรับส่งอีเมลแจ้งเตือนผ่าน Terminal หรือ Cron job
# =========================================================================
curl -X POST https://mail.techwork.in.th/v1/send \\
  -H "Authorization: Bearer ${effectiveToken}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "from": "${effectiveSender}",
    "to": ["recipient@example.com"],
    "subject": "🚨 [Alert] ดิสก์เซิร์ฟเวอร์ใกล้เต็มเกิน 90%",
    "text": "กรุณาเคลียร์พื้นที่จัดเก็บข้อมูลบนเครื่องเซิร์ฟเวอร์โครงงานโดยด่วน"
  }'`
    }
  }

  return (
    <div className="space-y-6">
      {/* HERO HEADER */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 flex items-center justify-center shadow-xs">
              <Mail className="h-4.5 w-4.5" />
            </div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-900 dark:text-white">
              ระบบส่งอีเมลกลาง (LBtech Mail Gateway & SMTP)
            </h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              พร้อมใช้งาน (Operational)
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-3xl leading-relaxed">
            บริการส่งอีเมลมาตรฐานองค์กรสำหรับโครงงาน IoT, บอร์ดไมโครคอนโทรลเลอร์ (ESP32 / Pi) และเว็บแอปพลิเคชัน รองรับทั้ง <strong>REST API</strong> และ <strong>SMTP Submission</strong> ผ่านจุดส่งออก Egress IP <code className="bg-zinc-100 dark:bg-zinc-800 px-1 py-0.5 rounded font-mono text-zinc-800 dark:text-zinc-200">82.26.104.212</code> พร้อมลายมือชื่อดิจิทัล DKIM 2048-bit และ SPF การันตีส่งเข้า Inbox 100%
          </p>
        </div>

        {/* Action button to open external Web Console */}
        <div className="flex items-center gap-2 shrink-0">
          <a
            href="https://mail.techwork.in.th"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors shadow-2xs"
            title="เปิดคอนโซลเว็บระบบอีเมลเต็มรูปแบบ"
          >
            <span>เปิดเว็บคอนโซล (mail.techwork.in.th)</span>
            <ExternalLink className="h-3.5 w-3.5 text-zinc-400" />
          </a>
        </div>
      </div>

      {/* QUICK SYSTEM SPEC CHIPS */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <span className="text-[11px] text-zinc-400 block font-medium">SMTP Server Host</span>
          <span className="font-mono font-semibold text-zinc-900 dark:text-white text-xs truncate block">
            mail.techwork.in.th
          </span>
        </div>
        <div className="p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <span className="text-[11px] text-zinc-400 block font-medium">SMTP Ports</span>
          <span className="font-mono font-semibold text-zinc-900 dark:text-white text-xs block">
            587 (STARTTLS) / 465 (SSL)
          </span>
        </div>
        <div className="p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <span className="text-[11px] text-zinc-400 block font-medium">REST API Endpoint</span>
          <span className="font-mono font-semibold text-zinc-900 dark:text-white text-xs truncate block">
            POST /v1/send
          </span>
        </div>
        <div className="p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <span className="text-[11px] text-zinc-400 block font-medium">Deliverability Status</span>
          <span className="font-semibold text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-1">
            <CheckCircle2 className="h-3.5 w-3.5" />
            SPF + DKIM + DMARC Pass
          </span>
        </div>
      </div>

      {/* SUB-TABS NAVIGATION */}
      <div className="flex border-b border-zinc-200 dark:border-zinc-800 text-xs font-medium space-x-1 sm:space-x-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveSubTab('overview')}
          className={`flex items-center gap-1.5 pb-2.5 px-3 border-b-2 transition-colors cursor-pointer shrink-0 ${
            activeSubTab === 'overview'
              ? 'border-zinc-900 dark:border-zinc-100 text-zinc-900 dark:text-white font-semibold'
              : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
          }`}
        >
          <User className="h-4 w-4" />
          <span>ภาพรวมและบัญชีของฉัน</span>
          {userProfile && (
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 ml-0.5" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('sandbox')}
          className={`flex items-center gap-1.5 pb-2.5 px-3 border-b-2 transition-colors cursor-pointer shrink-0 ${
            activeSubTab === 'sandbox'
              ? 'border-zinc-900 dark:border-zinc-100 text-zinc-900 dark:text-white font-semibold'
              : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
          }`}
        >
          <Send className="h-4 w-4" />
          <span>ทดสอบส่งเมลจริง (Sandbox)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('code')}
          className={`flex items-center gap-1.5 pb-2.5 px-3 border-b-2 transition-colors cursor-pointer shrink-0 ${
            activeSubTab === 'code'
              ? 'border-zinc-900 dark:border-zinc-100 text-zinc-900 dark:text-white font-semibold'
              : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
          }`}
        >
          <FileCode className="h-4 w-4" />
          <span>โค้ดตัวอย่าง IoT & Web</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('architecture')}
          className={`flex items-center gap-1.5 pb-2.5 px-3 border-b-2 transition-colors cursor-pointer shrink-0 ${
            activeSubTab === 'architecture'
              ? 'border-zinc-900 dark:border-zinc-100 text-zinc-900 dark:text-white font-semibold'
              : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
          }`}
        >
          <Shield className="h-4 w-4" />
          <span>สถาปัตยกรรม & DNS</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* SUB-TAB 1: ACCOUNT & QUOTA DASHBOARD                                      */}
      {/* ========================================================================= */}
      {activeSubTab === 'overview' && (
        <div className="space-y-5 animate-in fade-in duration-150">
          {!userProfile ? (
            /* Not logged in: Show Login / Register / Token input card */
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 sm:p-6 shadow-xs max-w-xl mx-auto space-y-4">
              <div className="text-center space-y-1">
                <div className="h-10 w-10 rounded-full bg-zinc-100 dark:bg-zinc-800 mx-auto flex items-center justify-center text-zinc-700 dark:text-zinc-300">
                  <Key className="h-5 w-5" />
                </div>
                <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-white">
                  เข้าสู่ระบบบัญชี Mail Gateway
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                  เข้าสู่ระบบเพื่อดูโควตาส่งเมล, จัดการที่อยู่อีเมลผู้ส่ง (@techwork.in.th) และรับ Bearer Token สำหรับเขียนลงโค้ด
                </p>
              </div>

              {/* Segmented Auth Mode */}
              <div className="grid grid-cols-3 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setAuthMode('login')}
                  className={`py-1.5 rounded-md transition-all cursor-pointer ${
                    authMode === 'login'
                      ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-2xs font-semibold'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  เข้าสู่ระบบ
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('register')}
                  className={`py-1.5 rounded-md transition-all cursor-pointer ${
                    authMode === 'register'
                      ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-2xs font-semibold'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  สมัครใหม่
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('token')}
                  className={`py-1.5 rounded-md transition-all cursor-pointer ${
                    authMode === 'token'
                      ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-2xs font-semibold'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  กรอก Token เอง
                </button>
              </div>

              {authError && (
                <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-600 dark:text-red-400 font-medium">
                  {authError}
                </div>
              )}

              {/* Form 1: Login */}
              {authMode === 'login' && (
                <form onSubmit={handleLogin} className="space-y-3 text-xs">
                  <div>
                    <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                      ชื่อผู้ใช้ หรือ อีเมล
                    </label>
                    <input
                      type="text"
                      value={loginIdentifier}
                      onChange={(e) => setLoginIdentifier(e.target.value)}
                      placeholder="เช่น 66319090001 หรือ user@techwork.in.th"
                      required
                      className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                      รหัสผ่าน
                    </label>
                    <input
                      type="password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="รหัสผ่านบัญชี"
                      required
                      className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white focus:outline-hidden"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmittingAuth}
                    className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-900 font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {isSubmittingAuth && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                    <span>เข้าสู่ระบบ</span>
                  </button>
                </form>
              )}

              {/* Form 2: Register */}
              {authMode === 'register' && (
                <form onSubmit={handleRegister} className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                        ชื่อผู้ใช้ (Username)
                      </label>
                      <input
                        type="text"
                        value={regUsername}
                        onChange={(e) => setRegUsername(e.target.value)}
                        placeholder="เช่น 66319090001"
                        required
                        className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white focus:outline-hidden font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                        ชื่อ-นามสกุล / ชื่อผู้แสดง
                      </label>
                      <input
                        type="text"
                        value={regDisplayName}
                        onChange={(e) => setRegDisplayName(e.target.value)}
                        placeholder="เช่น สมชาย ใจดี"
                        required
                        className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white focus:outline-hidden"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                        อีเมลติดต่อ
                      </label>
                      <input
                        type="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="user@example.com"
                        required
                        className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white focus:outline-hidden"
                      />
                    </div>

                    <div>
                      <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                        รหัสผ่าน (อย่างน้อย 8 ตัวอักษร)
                      </label>
                      <input
                        type="password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="••••••••"
                        minLength={8}
                        required
                        className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white focus:outline-hidden"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                      วัตถุประสงค์การใช้งาน (อย่างน้อย 10 ตัวอักษร)
                    </label>
                    <textarea
                      value={regPurpose}
                      onChange={(e) => setRegPurpose(e.target.value)}
                      rows={2}
                      minLength={10}
                      required
                      placeholder="เช่น ใช้ส่งการแจ้งเตือนเซนเซอร์อุณหภูมิในโครงงานวิจัย"
                      className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white focus:outline-hidden"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmittingAuth}
                    className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-900 font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {isSubmittingAuth && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                    <span>สมัครสมาชิกและรับ Token ทันที (Auto-Approved)</span>
                  </button>
                </form>
              )}

              {/* Form 3: Manual Token Input */}
              {authMode === 'token' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                      ระบุ Bearer Token หรือ API Key (ขึ้นต้นด้วย lbta_ หรือ lbm_)
                    </label>
                    <input
                      type="password"
                      placeholder="lbta_..."
                      onChange={(e) => setMailToken(e.target.value)}
                      value={mailToken}
                      className="w-full px-3 py-2 font-mono bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white focus:outline-hidden"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSaveToken(mailToken)}
                    disabled={!mailToken}
                    className="w-full py-2.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-900 font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    บันทึกและเชื่อมต่อ
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* Logged In View */
            <div className="space-y-5">
              {/* User Profile Card */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-300 font-bold text-sm">
                    {userProfile.username.substring(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm sm:text-base text-zinc-900 dark:text-white">
                        {userProfile.displayName}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 uppercase">
                        {userProfile.role}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                        {userProfile.status}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-500 font-mono mt-0.5">
                      {userProfile.username}@techwork.in.th • ติดต่อ: {userProfile.email}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fetchUserProfile(mailToken)}
                    className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 text-xs transition-colors cursor-pointer"
                    title="รีเฟรชข้อมูลโควตา"
                  >
                    <RefreshCw className={`h-4 w-4 ${loadingAuth ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 text-xs font-medium cursor-pointer hover:bg-red-100 transition-colors"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>ออกจากระบบ</span>
                  </button>
                </div>
              </div>

              {/* Quotas & Usage Metrics */}
              {userLimits && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                    <span className="text-[11px] text-zinc-400 font-medium">ส่งแล้ววันนี้ (Usage Today)</span>
                    <div className="text-lg font-bold font-mono text-zinc-900 dark:text-white mt-1">
                      {usageToday.messages} <span className="text-xs font-normal text-zinc-500">ฉบับ</span>
                    </div>
                    <span className="text-[10px] text-zinc-400 block mt-0.5">
                      ผู้รับทั้งหมด {usageToday.recipients} รายการ
                    </span>
                  </div>

                  <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                    <span className="text-[11px] text-zinc-400 font-medium">โควตาต่อชั่วโมง</span>
                    <div className="text-lg font-bold font-mono text-zinc-900 dark:text-white mt-1">
                      {userLimits.perHour} <span className="text-xs font-normal text-zinc-500">ฉบับ/ชม.</span>
                    </div>
                    <span className="text-[10px] text-zinc-400 block mt-0.5">
                      ส่งได้สูงสุด {userLimits.ratePerMinute} ฉบับ/นาที
                    </span>
                  </div>

                  <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                    <span className="text-[11px] text-zinc-400 font-medium">โควตาต่อวัน</span>
                    <div className="text-lg font-bold font-mono text-zinc-900 dark:text-white mt-1">
                      {userLimits.perDay} <span className="text-xs font-normal text-zinc-500">ฉบับ/วัน</span>
                    </div>
                    <span className="text-[10px] text-zinc-400 block mt-0.5">
                      รีเซ็ตโควตาทุกเที่ยงคืน
                    </span>
                  </div>

                  <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                    <span className="text-[11px] text-zinc-400 font-medium">ผู้รับสูงสุดต่อฉบับ</span>
                    <div className="text-lg font-bold font-mono text-zinc-900 dark:text-white mt-1">
                      {userLimits.maxRecipients} <span className="text-xs font-normal text-zinc-500">ที่อยู่</span>
                    </div>
                    <span className="text-[10px] text-zinc-400 block mt-0.5">
                      ขนาดไฟล์แนบ {Math.round(userLimits.maxMessageBytes / (1024 * 1024))} MB
                    </span>
                  </div>
                </div>
              )}

              {/* Sender Identities Card */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-zinc-900 dark:text-white uppercase tracking-wider">
                      ที่อยู่อีเมลผู้ส่งที่ได้รับอนุมัติ (Authorized Sender Identities)
                    </h3>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      อีเมลที่คุณสามารถใช้เป็นชื่อผู้ส่ง (From) ได้ตามนโยบายป้องกันการสวมรอย (Anti-Spoofing)
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowReserveModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>ขอจองชื่อผู้ส่งใหม่</span>
                  </button>
                </div>

                {reserveSuccess && (
                  <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-700 dark:text-emerald-300">
                    {reserveSuccess}
                  </div>
                )}

                <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
                  {identities.length > 0 ? (
                    identities.map((id) => (
                      <div key={id.id} className="p-3 flex items-center justify-between text-xs bg-zinc-50/50 dark:bg-zinc-800/40">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-zinc-900 dark:text-white">
                            {id.address}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                            {id.status}
                          </span>
                        </div>
                        <span className="text-[11px] text-zinc-400">
                          {id.purpose || 'ใช้งานทั่วไป'}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="p-3 text-xs text-zinc-500">
                      ที่อยู่เริ่มต้น: <code className="font-mono font-bold text-zinc-800 dark:text-zinc-200">{userProfile.username}@techwork.in.th</code>
                    </div>
                  )}
                </div>
              </div>

              {/* Active Token Display */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    Bearer Token ประจำบัญชี (ใช้เขียนในโค้ดหรือ Header)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(mailToken)
                      setCopiedKey(true)
                      setTimeout(() => setCopiedKey(false), 2000)
                    }}
                    className="inline-flex items-center gap-1 text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    {copiedKey ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span className="text-emerald-600 font-semibold">คัดลอกแล้ว</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>คัดลอก Token</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="p-2.5 bg-zinc-50 dark:bg-zinc-800 rounded-lg font-mono text-xs text-zinc-700 dark:text-zinc-300 break-all select-all border border-zinc-200 dark:border-zinc-700">
                  {mailToken}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-TAB 2: TEST MAIL SANDBOX                                              */}
      {/* ========================================================================= */}
      {activeSubTab === 'sandbox' && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-6 shadow-xs space-y-5 animate-in fade-in duration-150">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
              <Send className="h-4 w-4" />
              <span>ทดสอบส่งอีเมลจริงไปยังผู้รับ (Interactive Sandbox)</span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              ทดสอบส่งอีเมลจริงจากบราวเซอร์เข้ากล่องจดหมาย (เช่น Gmail, Outlook, Yahoo) ระบบจะประทับตราลายเซ็น DKIM 2048-bit และส่งตรงจาก Egress IP <code className="font-mono">82.26.104.212</code>
            </p>
          </div>

          {/* Quick Template Chips */}
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <span className="text-zinc-400 font-medium text-[11px]">เทมเพลตด่วน:</span>
            <button
              type="button"
              onClick={() => applyTemplate('temp_alert')}
              className="px-2.5 py-1 rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 text-zinc-700 dark:text-zinc-300 cursor-pointer text-[11px]"
            >
              🚨 แจ้งเตือนอุณหภูมิเกินกำหนด
            </button>
            <button
              type="button"
              onClick={() => applyTemplate('daily_report')}
              className="px-2.5 py-1 rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 text-zinc-700 dark:text-zinc-300 cursor-pointer text-[11px]"
            >
              📊 รายงานสถานะประจำวัน
            </button>
            <button
              type="button"
              onClick={() => applyTemplate('motion_alert')}
              className="px-2.5 py-1 rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 text-zinc-700 dark:text-zinc-300 cursor-pointer text-[11px]"
            >
              🔔 ตรวจพบการเคลื่อนไหว
            </button>
          </div>

          <form onSubmit={handleSendTestMail} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                  อีเมลผู้ส่ง (From)
                </label>
                {identities.length > 0 ? (
                  <select
                    value={sendFrom}
                    onChange={(e) => setSendFrom(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white font-mono"
                  >
                    {identities.map((i) => (
                      <option key={i.id} value={i.address}>
                        {i.address}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={sendFrom}
                    onChange={(e) => setSendFrom(e.target.value)}
                    placeholder="เช่น user@techwork.in.th"
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white font-mono"
                  />
                )}
                <span className="text-[10px] text-zinc-400 mt-0.5 block">
                  ต้องเป็นชื่อที่บัญชีนี้ได้รับอนุมัติ (@techwork.in.th)
                </span>
              </div>

              <div>
                <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                  อีเมลผู้รับ (To) *
                </label>
                <input
                  type="email"
                  value={sendTo}
                  onChange={(e) => setSendTo(e.target.value)}
                  placeholder="เช่น your_email@gmail.com"
                  required
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white"
                />
                <span className="text-[10px] text-zinc-400 mt-0.5 block">
                  ระบุอีเมลจริงของคุณเพื่อตรวจสอบการส่งถึง Inbox
                </span>
              </div>
            </div>

            <div>
              <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                หัวข้ออีเมล (Subject) *
              </label>
              <input
                type="text"
                value={sendSubject}
                onChange={(e) => setSendSubject(e.target.value)}
                required
                className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white font-medium"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-zinc-700 dark:text-zinc-300 font-medium">
                  เนื้อหาอีเมล (Message Content)
                </label>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isHtmlBody}
                      onChange={(e) => setIsHtmlBody(e.target.checked)}
                      className="rounded border-zinc-300"
                    />
                    <span className="text-[11px] text-zinc-500">HTML Code</span>
                  </label>
                </div>
              </div>
              <textarea
                value={sendBody}
                onChange={(e) => setSendBody(e.target.value)}
                rows={6}
                required
                className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white font-mono text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={isSending}
              className="w-full sm:w-auto px-6 py-2.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-900 font-semibold cursor-pointer disabled:opacity-50 transition-colors flex items-center justify-center gap-2 shadow-xs"
            >
              {isSending ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>กำลังส่งอีเมลผ่าน Egress Gateway...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span>ส่งอีเมลทดสอบทันที (Send Test Mail)</span>
                </>
              )}
            </button>
          </form>

          {/* Result Alert Box */}
          {sendResult && (
            <div
              className={`p-4 rounded-xl border text-xs space-y-2 animate-in fade-in duration-200 ${
                sendResult.success
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                  : 'bg-red-50/70 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200'
              }`}
            >
              <div className="flex items-center gap-2 font-bold text-sm">
                {sendResult.success ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span>{sendResult.message}</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400" />
                    <span>{sendResult.message}</span>
                  </>
                )}
              </div>

              {sendResult.success && sendResult.messageId && (
                <div className="space-y-1 pt-1 border-t border-emerald-200/60 dark:border-emerald-800/60 font-mono text-[11px]">
                  <div>
                    <span className="text-emerald-700 dark:text-emerald-400">Message ID:</span>{' '}
                    <span className="select-all">{sendResult.messageId}</span>
                  </div>
                  <div>
                    <span className="text-emerald-700 dark:text-emerald-400">สถานะคิว:</span>{' '}
                    <span>{sendResult.status} (ใช้เวลา {sendResult.latencyMs} ms)</span>
                  </div>
                  <div className="text-emerald-800 dark:text-emerald-300 font-sans mt-2">
                    💡 โปรดตรวจสอบในกล่องจดหมายหลัก (Inbox) ของผู้รับ อีเมลจะไม่ตกสแปมเนื่องจากลงลายมือชื่อ DKIM และยืนยัน SPF จาก IP 82.26.104.212 สมบูรณ์แบบ
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-TAB 3: CODE EXAMPLES                                                  */}
      {/* ========================================================================= */}
      {activeSubTab === 'code' && (
        <div className="space-y-4 animate-in fade-in duration-150">
          {/* Code Lang Selector */}
          <div className="flex items-center gap-1.5 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg overflow-x-auto text-xs font-medium">
            <button
              type="button"
              onClick={() => setSelectedCodeLang('esp32-rest')}
              className={`px-3 py-1.5 rounded-md cursor-pointer transition-all shrink-0 ${
                selectedCodeLang === 'esp32-rest'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-2xs font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              ESP32 (REST API)
            </button>
            <button
              type="button"
              onClick={() => setSelectedCodeLang('esp32-smtp')}
              className={`px-3 py-1.5 rounded-md cursor-pointer transition-all shrink-0 ${
                selectedCodeLang === 'esp32-smtp'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-2xs font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              ESP32 (SMTP Port 465)
            </button>
            <button
              type="button"
              onClick={() => setSelectedCodeLang('python-requests')}
              className={`px-3 py-1.5 rounded-md cursor-pointer transition-all shrink-0 ${
                selectedCodeLang === 'python-requests'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-2xs font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              Python (REST API)
            </button>
            <button
              type="button"
              onClick={() => setSelectedCodeLang('python-smtp')}
              className={`px-3 py-1.5 rounded-md cursor-pointer transition-all shrink-0 ${
                selectedCodeLang === 'python-smtp'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-2xs font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              Python (smtplib)
            </button>
            <button
              type="button"
              onClick={() => setSelectedCodeLang('nodejs')}
              className={`px-3 py-1.5 rounded-md cursor-pointer transition-all shrink-0 ${
                selectedCodeLang === 'nodejs'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-2xs font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              Node.js / Webhook
            </button>
            <button
              type="button"
              onClick={() => setSelectedCodeLang('curl')}
              className={`px-3 py-1.5 rounded-md cursor-pointer transition-all shrink-0 ${
                selectedCodeLang === 'curl'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-2xs font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              cURL (Terminal)
            </button>
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-zinc-900 dark:text-white">
                {codeExamples[selectedCodeLang].title}
              </h3>
              <span className="text-[11px] text-zinc-400">
                Token ถูกกรอกลงในโค้ดตัวอย่างให้อัตโนมัติ
              </span>
            </div>

            <CodeViewer
              code={codeExamples[selectedCodeLang].code}
              language={codeExamples[selectedCodeLang].lang}
              title={selectedCodeLang}
              theme={resolvedTheme}
            />
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-TAB 4: ARCHITECTURE & SPECS                                           */}
      {/* ========================================================================= */}
      {activeSubTab === 'architecture' && (
        <div className="space-y-5 animate-in fade-in duration-150">
          {/* SMTP Submission Parameters Table */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5 shadow-xs space-y-3">
            <h3 className="text-xs font-bold text-zinc-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
              <Terminal className="h-4 w-4" />
              <span>พารามิเตอร์การเชื่อมต่อ SMTP Submission</span>
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-400 font-semibold">
                    <th className="py-2 px-3">พารามิเตอร์</th>
                    <th className="py-2 px-3">ค่าการตั้งค่า</th>
                    <th className="py-2 px-3">คำอธิบาย</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  <tr>
                    <td className="py-2.5 px-3 font-semibold text-zinc-800 dark:text-zinc-200">SMTP Host</td>
                    <td className="py-2.5 px-3 font-mono font-bold text-blue-600 dark:text-blue-400">mail.techwork.in.th</td>
                    <td className="py-2.5 px-3 text-zinc-500">โดเมนเซิร์ฟเวอร์ SMTP เกตเวย์กลาง</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-semibold text-zinc-800 dark:text-zinc-200">Port (STARTTLS)</td>
                    <td className="py-2.5 px-3 font-mono font-bold text-zinc-900 dark:text-white">587</td>
                    <td className="py-2.5 px-3 text-zinc-500">มาตรฐานสากล แนะนำสำหรับโปรแกรมอีเมลและบอร์ด IoT ทั่วไป</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-semibold text-zinc-800 dark:text-zinc-200">Port (SMTPS / SSL)</td>
                    <td className="py-2.5 px-3 font-mono font-bold text-zinc-900 dark:text-white">465</td>
                    <td className="py-2.5 px-3 text-zinc-500">Implicit SSL เข้ารหัสทันทีก่อน Handshake (เสถียรบนไมโครคอนโทรลเลอร์)</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-semibold text-zinc-800 dark:text-zinc-200">Username</td>
                    <td className="py-2.5 px-3 font-mono text-zinc-700 dark:text-zinc-300">username@techwork.in.th หรือ Bearer Token</td>
                    <td className="py-2.5 px-3 text-zinc-500">ใช้ชื่อผู้ใช้ หรือ Token ขึ้นต้นด้วย lbta_... ได้โดยตรง</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-semibold text-zinc-800 dark:text-zinc-200">Password</td>
                    <td className="py-2.5 px-3 font-mono text-zinc-700 dark:text-zinc-300">รหัสผ่านบัญชี หรือ Bearer Token</td>
                    <td className="py-2.5 px-3 text-zinc-500">รองรับทั้งรหัสผ่านที่ตั้งตอนสมัคร และ Bearer Token</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-semibold text-zinc-800 dark:text-zinc-200">Egress Relay IP</td>
                    <td className="py-2.5 px-3 font-mono text-zinc-900 dark:text-white">82.26.104.212</td>
                    <td className="py-2.5 px-3 text-zinc-500">จุดปล่อยอีเมลขาออกสู่เครือข่ายอินเทอร์เน็ตสากล</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Deliverability & Trust Architecture */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5 shadow-xs space-y-3">
            <h3 className="text-xs font-bold text-zinc-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>มาตรฐานความน่าเชื่อถือและการป้องกันสแปม (Inbox Deliverability)</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-800/40 space-y-1">
                <span className="font-bold text-zinc-900 dark:text-white flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  SPF Verified
                </span>
                <p className="text-[11px] text-zinc-500 leading-relaxed">
                  ระบุเฉพาะ IP <code>82.26.104.212</code> มีสิทธิ์ส่งอีเมลในนาม <code>techwork.in.th</code> ป้องกันการปลอมแปลงจากเซิร์ฟเวอร์อื่น
                </p>
              </div>

              <div className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-800/40 space-y-1">
                <span className="font-bold text-zinc-900 dark:text-white flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  DKIM 2048-bit Signed
                </span>
                <p className="text-[11px] text-zinc-500 leading-relaxed">
                  สร้างลายมือชื่อดิจิทัล RSA 2048-bit ลงใน Header ของอีเมลทุกฉบับ การันตีว่าข้อความไม่ถูกดัดแปลงระหว่างทาง
                </p>
              </div>

              <div className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-800/40 space-y-1">
                <span className="font-bold text-zinc-900 dark:text-white flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  DMARC Alignment
                </span>
                <p className="text-[11px] text-zinc-500 leading-relaxed">
                  นโยบาย DMARC ครบถ้วน ช่วยให้ผู้รับ (Gmail, Outlook, Yahoo) ตรวจพบและยอมรับเข้ากล่องจดหมายหลัก 100%
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: RESERVE SENDER IDENTITY */}
      {showReserveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 sm:p-6 max-w-md w-full shadow-2xl space-y-4">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                ขอจองชื่อผู้ส่งใหม่ (Reserve Sender Identity)
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                สร้างที่อยู่อีเมลเฉพาะสำหรับโครงงานของคุณ เช่น <code className="font-mono">smart-farm@techwork.in.th</code>
              </p>
            </div>

            {reserveError && (
              <div className="p-2.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-600 dark:text-red-400 font-medium">
                {reserveError}
              </div>
            )}

            <form onSubmit={handleReserveIdentity} className="space-y-3 text-xs">
              <div>
                <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                  ชื่อหน้าอีเมล (Prefix)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={reservePrefix}
                    onChange={(e) => setReservePrefix(e.target.value)}
                    placeholder="เช่น smart-farm, fire-alarm"
                    required
                    pattern="[a-zA-Z0-9_\-]+"
                    className="flex-1 px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white font-mono focus:outline-hidden"
                  />
                  <select
                    value={reserveDomain}
                    onChange={(e) => setReserveDomain(e.target.value as any)}
                    className="px-2.5 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white font-mono text-xs cursor-pointer"
                  >
                    <option value="techwork.in.th">@techwork.in.th</option>
                    <option value="mail.techwork.in.th">@mail.techwork.in.th</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                  วัตถุประสงค์ในการใช้งาน (ระบุชื่อโครงงานหรือฟังก์ชัน)
                </label>
                <textarea
                  value={reservePurpose}
                  onChange={(e) => setReservePurpose(e.target.value)}
                  rows={2}
                  required
                  placeholder="เช่น ใช้ส่งการแจ้งเตือนจากบอร์ด ESP32 ตรวจวัดสภาพอากาศ"
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-white focus:outline-hidden"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowReserveModal(false)}
                  className="px-4 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-medium hover:bg-zinc-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={reserveLoading}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-900 font-semibold cursor-pointer disabled:opacity-50"
                >
                  {reserveLoading && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                  <span>ยืนยันการจองชื่อ</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default MailGatewayWorkspace
