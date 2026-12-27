import { encryptJson } from "../services/crypto.js";
import type { SqlClient } from "./sql.js";

/** Idempotent demo data: 李奶奶、家人小李、两种药、一个位置点。 */
export async function seedDemo(db: SqlClient, masterKey: Buffer) {
  const now = Date.now();
  const ignoreExisting = db.driver === "mysql"
    ? "ON DUPLICATE KEY UPDATE id = id"
    : "ON CONFLICT (id) DO NOTHING";
  const elder = db.prepare(
    `INSERT INTO elders (id, display_name, birth_year, gender, cognitive_note_enc, created_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ${ignoreExisting}`
  );
  await elder.run("e_li", "李奶奶", 1948, "female", null, now);

  const healthIgnoreExisting = db.driver === "mysql"
    ? "ON DUPLICATE KEY UPDATE elder_id = elder_id"
    : "ON CONFLICT (elder_id) DO NOTHING";
  const health = db.prepare(
    `INSERT INTO health_profiles
      (elder_id, conditions_json, allergies_json, diet_notes, home_address, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ${healthIgnoreExisting}`
  );
  await health.run(
    "e_li",
    JSON.stringify(["高血压", "2型糖尿病"]),
    JSON.stringify([]),
    "医生建议少盐少油、主食适量、晚饭七分饱",
    "南京市鼓楼区湖南路街道 3 号院 2 栋",
    now
  );

  const vital = db.prepare(
    `INSERT INTO vital_records (id, elder_id, systolic, diastolic, glucose, ts, source)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ${ignoreExisting}`
  );
  await vital.run("vt_seed_1", "e_li", 132, 84, 6.6, now - 2 * 24 * 60 * 60 * 1000, "demo");
  await vital.run("vt_seed_2", "e_li", 128, 80, 6.2, now - 24 * 60 * 60 * 1000, "demo");
  await vital.run("vt_seed_3", "e_li", 126, 78, 6.0, now - 3 * 60 * 60 * 1000, "demo");

  const user = db.prepare(
    `INSERT INTO users (id, role, display_name, elder_id, created_at)
     VALUES (?, ?, ?, ?, ?)
     ${ignoreExisting}`
  );
  await user.run("u_elder", "elder", "李奶奶", "e_li", now);
  await user.run("u_family", "family", "小李", null, now);
  await user.run("u_inst", "institution", "社区养老中心", null, now);
  await user.run("u_admin", "admin", "管理员", null, now);
  // 演示手机号 13800001234 同时绑定到演示家人账号「小李」：评审在 /login/family 用手机号 + 演示验证码
  // 登录时，findOrCreateFamilyUser 按 users.phone 命中 u_family，直接进入已绑定李奶奶的家属概览，
  // 而不是新建一个没有绑定长辈的空账号。历史库里该字段为空时在每次 seed 时补齐。
  await db.exec("UPDATE users SET phone = '13800001234' WHERE id = 'u_family' AND phone IS NULL");

  const link = db.prepare(
    `INSERT INTO family_links (id, family_user_id, elder_id, relation, status, phone, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ${ignoreExisting}`
  );
  await link.run("fl_1", "u_family", "e_li", "daughter", "active", "13800001234", now);
  // 演示库每次启动都会 seed：为历史已存在的家人链接补上联系电话
  await db.exec("UPDATE family_links SET phone = '13800001234' WHERE id = 'fl_1' AND phone IS NULL");

  // 每天留一条未读家人留言和一条长辈回话，首次进入长辈端/家人端就能看到真实互动。
  const messageYmd = `${new Date(now).getFullYear()}${String(new Date(now).getMonth() + 1).padStart(2, "0")}${String(new Date(now).getDate()).padStart(2, "0")}`;
  const familyMessage = db.prepare(
    `INSERT INTO family_messages
      (id, elder_id, family_user_id, from_role, content, kind, \`read\`, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ${ignoreExisting}`
  );
  await familyMessage.run(
    `msg_seed_family_${messageYmd}`,
    "e_li",
    "u_family",
    "family",
    "妈，今天降温，出门记得加件外套。",
    "care",
    0,
    now - 8 * 60 * 1000
  );
  await familyMessage.run(
    `msg_seed_elder_${messageYmd}`,
    "e_li",
    "u_family",
    "elder",
    "我今天在小区走了两圈，挺好的，你们放心。",
    "peace",
    0,
    now - 40 * 60 * 1000
  );

  const med = db.prepare(
    `INSERT INTO medications
      (id, elder_id, name, generic_name, spec, dosage, schedule_json, photo_upload_id, notes_enc, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ${ignoreExisting}`
  );
  await med.run(
    "med_1",
    "e_li",
    "氨氯地平",
    "苯磺酸氨氯地平",
    "5mg",
    "每日一次，每次 1 片",
    JSON.stringify([{ time: "08:00" }]),
    null,
    null,
    now,
    now
  );
  await med.run(
    "med_2",
    "e_li",
    "二甲双胍",
    "盐酸二甲双胍",
    "0.5g",
    "每日两次，每次 1 片",
    JSON.stringify([{ time: "08:00" }, { time: "18:00" }]),
    null,
    null,
    now,
    now
  );

  // 演示数据每天保持“今天已吃过一次”，让依从率与用药卡片不至于空白。
  const eight = new Date(now);
  eight.setHours(8, 0, 0, 0);
  if (now >= eight.getTime()) {
    const ymd = `${eight.getFullYear()}${String(eight.getMonth() + 1).padStart(2, "0")}${String(eight.getDate()).padStart(2, "0")}`;
    await db
      .prepare(
        `INSERT INTO medication_logs (id, medication_id, elder_id, status, scheduled_time, ts)
         VALUES (?, ?, ?, ?, ?, ?)
         ${ignoreExisting}`
      )
      .run(`ml_seed_${ymd}`, "med_1", "e_li", "taken", "08:00", eight.getTime());
  }

  // 早上第二种药也补一条已服记录：演示时“今天 2/3 次、还差晚上一次”更完整。
  const morningSecond = new Date(now);
  morningSecond.setHours(8, 25, 0, 0);
  if (now >= morningSecond.getTime()) {
    const ymd = `${morningSecond.getFullYear()}${String(morningSecond.getMonth() + 1).padStart(2, "0")}${String(morningSecond.getDate()).padStart(2, "0")}`;
    await db
      .prepare(
        `INSERT INTO medication_logs (id, medication_id, elder_id, status, scheduled_time, ts)
         VALUES (?, ?, ?, ?, ?, ?)
         ${ignoreExisting}`
      )
      .run(`ml_seed_morning_${ymd}`, "med_2", "e_li", "taken", "08:00", morningSecond.getTime());
  }

  // 过去 6 天补一份接近真实的服药记录（17/18 次），让家人周报的依从率有参考价值。
  const historicalDoses = [
    { medicationId: "med_1", time: "08:00" },
    { medicationId: "med_2", time: "08:00" },
    { medicationId: "med_2", time: "18:00" }
  ] as const;
  const historicalLog = db.prepare(
    `INSERT INTO medication_logs (id, medication_id, elder_id, status, scheduled_time, ts)
     VALUES (?, ?, ?, ?, ?, ?)
     ${ignoreExisting}`
  );
  for (let daysAgo = 1; daysAgo <= 6; daysAgo += 1) {
    const day = new Date(now);
    day.setDate(day.getDate() - daysAgo);
    const ymd = `${day.getFullYear()}${String(day.getMonth() + 1).padStart(2, "0")}${String(day.getDate()).padStart(2, "0")}`;
    for (const [index, dose] of historicalDoses.entries()) {
      // 留一次漏服，让周报既真实又有可讲的建议。
      if (daysAgo === 2 && index === 2) continue;
      const [hour, minute] = dose.time.split(":").map(Number);
      const ts = new Date(day);
      ts.setHours(hour ?? 0, minute ?? 0, 0, 0);
      await historicalLog.run(
        `ml_seed_hist_${ymd}_${dose.medicationId}_${hour}${minute}`,
        dose.medicationId,
        "e_li",
        "taken",
        dose.time,
        ts.getTime()
      );
    }
  }

  const loc = db.prepare(
    `INSERT INTO location_points (id, elder_id, lat_enc, lng_enc, accuracy, source, ts)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ${ignoreExisting}`
  );
  await loc.run(
    "loc_seed",
    "e_li",
    encryptJson(masterKey, 32.044),
    encryptJson(masterKey, 118.783),
    25,
    "demo",
    now - 120_000
  );
  // 每次启动刷新演示位置时间，避免首页显示几小时前的旧位置。
  // 但只要长辈上报过真实定位，就不能再用演示位置抢占“最新位置”。
  const hasRealLocation = await db
    .prepare(
      "SELECT 1 FROM location_points WHERE elder_id = 'e_li' AND id <> 'loc_seed' AND source <> 'demo' LIMIT 1"
    )
    .get();
  if (!hasRealLocation) {
    await db
      .prepare("UPDATE location_points SET ts = ? WHERE id = 'loc_seed'")
      .run(now - 120_000);
  }

  const geofence = db.prepare(
    `INSERT INTO geofences
      (id, elder_id, name, shape_json, schedule_json, notify_on_json, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
     ${ignoreExisting}`
  );
  await geofence.run(
    "gf_home",
    "e_li",
    "家附近",
    JSON.stringify({ type: "circle", center: [118.781, 32.041], radius: 800 }),
    null,
    JSON.stringify(["exit"]),
    now,
    now
  );

  // 安全历史：一次已处理的越界和一次已处理的回家求助。
  // 默认保持“当前位置在家附近”，让首页是平静状态；现场演示越界时用“模拟走出围栏”。
  const alert = db.prepare(
    `INSERT INTO safety_alerts
      (id, elder_id, type, level, payload_json, status, created_at, handled_by, handled_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ${ignoreExisting}`
  );
  await alert.run(
    "al_seed_geofence",
    "e_li",
    "geofence.exit",
    "warn",
    JSON.stringify({
      geofenceName: "家附近",
      distanceMeters: 1200,
      address: "湖南路与云南路交叉口",
      note: "去菜场买菜，已电话确认"
    }),
    "resolved",
    now - 3 * 24 * 60 * 60 * 1000,
    "u_family",
    now - 3 * 24 * 60 * 60 * 1000 + 12 * 60 * 1000
  );
  await alert.run(
    "al_seed_help",
    "e_li",
    "help_home",
    "high",
    JSON.stringify({
      currentAddress: "湖南路菜场",
      homeAddress: "南京市鼓楼区湖南路街道 3 号院 2 栋",
      lastLocation: {
        lat: 32.046,
        lng: 118.786,
        accuracy: 30,
        ts: now - 2 * 24 * 60 * 60 * 1000
      },
      locationSource: "browser",
      locationLive: false,
      note: "家人已接回"
    }),
    "resolved",
    now - 2 * 24 * 60 * 60 * 1000,
    "u_family",
    now - 2 * 24 * 60 * 60 * 1000 + 15 * 60 * 1000
  );

  // 家人端保留一条待确认的转账风险，演示“冷静期 -> 家人确认”的闭环。
  // 默认不产生打开的安全告警，首页仍保持平静。
  const confirm = db.prepare(
    `INSERT INTO family_confirms (id, elder_id, type, payload_json, status, created_at)
     VALUES (?, ?, ?, ?, 'pending', ?)
     ${ignoreExisting}`
  );
  await confirm.run(
    "fc_seed_transfer",
    "e_li",
    "transfer",
    JSON.stringify({
      amount: 3800,
      counterparty: "康养中心客服",
      reason: "对方称可以领取免费体检名额，要求先转保证金",
      requestedBy: "u_elder"
    }),
    now - 25 * 60 * 1000
  );

  const memory = db.prepare(
    `INSERT INTO memories
      (id, elder_id, title, time_range, place, people_json, tags_json, photo_ids_json,
       transcript_enc, summary, visibility, consent, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'family', 1, 'active', ?, ?)
     ${ignoreExisting}`
  );
  const demoMemories = [
    {
      id: "m_seed_river",
      title: "河边捉鱼的夏天",
      timeRange: "小时候",
      place: "苏州河边",
      people: ["母亲", "邻居"],
      tags: ["童年", "苏州"],
      transcript:
        "问：小时候住在哪里？\n答：我小时候住在苏州河边，夏天常和邻居下河捉鱼，回家晚了母亲会在岸上喊我。\n\n问：最难忘的是什么？\n答：母亲总在岸上喊我回家吃饭，我假装没听见。",
      summary: "小时候住在苏州河边，夏天常和邻居下河捉鱼，母亲总在岸上喊我回家吃饭。",
      createdAt: now - 3 * 24 * 60 * 60 * 1000
    },
    {
      id: "m_seed_workshop",
      title: "纺织厂的第一天",
      timeRange: "十八岁",
      place: "无锡国棉厂",
      people: ["师傅"],
      tags: ["工作", "青春"],
      transcript:
        "问：第一份工作是什么？\n答：我十八岁进无锡国棉厂当挡车工，第一天师傅教我看纱线，手把手教了三遍。\n\n问：最自豪的事？\n答：后来我带的徒弟比我还多。",
      summary: "十八岁进无锡国棉厂当挡车工，师傅手把手教看纱线，后来带出的徒弟比师傅还多。",
      createdAt: now - 2 * 24 * 60 * 60 * 1000
    },
    {
      id: "m_seed_newyear",
      title: "一家人的年夜饭",
      timeRange: "每年除夕",
      place: "南京老房子",
      people: ["老伴", "女儿"],
      tags: ["家庭", "春节"],
      transcript:
        "问：家里的年夜饭是谁做？\n答：每年除夕都是老伴负责烧菜，我负责包春卷，女儿贴春联。\n\n问：最喜欢哪道菜？\n答：最喜欢老伴做的红烧肉，孩子们也爱吃。",
      summary: "每年除夕老伴烧菜，我包春卷，女儿贴春联，一家人最喜欢红烧肉。",
      createdAt: now - 1 * 24 * 60 * 60 * 1000
    }
  ];
  for (const item of demoMemories) {
    await memory.run(
      item.id,
      "e_li",
      item.title,
      item.timeRange,
      item.place,
      JSON.stringify(item.people),
      JSON.stringify(item.tags),
      JSON.stringify([]),
      encryptJson(masterKey, item.transcript),
      item.summary,
      item.createdAt,
      item.createdAt
    );
  }
}
