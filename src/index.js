import {
  ActivityType,
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Client,
  ContainerBuilder,
  Events,
  GatewayIntentBits,
  InteractionType,
  ModalBuilder,
  PermissionFlagsBits,
  MediaGalleryBuilder,
  MessageFlags,
  REST,
  Routes,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  TextDisplayBuilder
} from "discord.js";

import { readFile, writeFile } from "node:fs/promises";

import { config } from "./config.js";

function getVerifyRoleId() {
  return config.verifyroleid.trim();
}

function isDiscordApiErrorCode(err, code) {
  return err?.code === code || err?.rawError?.code === code;
}

const applyCooldownFileUrl = new URL("./apply_cooldowns.json", import.meta.url);
let applyCooldowns = {};
const APPLY_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

const applyDecisionsFileUrl = new URL("./apply_decisions.json", import.meta.url);
let applyDecisions = {};

const ticketDbFileUrl = new URL("./ticket_db.json", import.meta.url);
let ticketDb = {};

async function loadApplyCooldowns() {
  try {
    const raw = await readFile(applyCooldownFileUrl, "utf8");
    const parsed = JSON.parse(raw);
    applyCooldowns = parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    applyCooldowns = {};
  }
}

async function saveApplyCooldowns() {
  await writeFile(applyCooldownFileUrl, JSON.stringify(applyCooldowns, null, 2), "utf8");
}

async function loadApplyDecisions() {
  try {
    const raw = await readFile(applyDecisionsFileUrl, "utf8");
    const parsed = JSON.parse(raw);
    applyDecisions = parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    applyDecisions = {};
  }
}

async function saveApplyDecisions() {
  await writeFile(applyDecisionsFileUrl, JSON.stringify(applyDecisions, null, 2), "utf8");
}

async function loadTicketDb() {
  try {
    const raw = await readFile(ticketDbFileUrl, "utf8");
    const parsed = JSON.parse(raw);
    ticketDb = parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    ticketDb = {};
  }
}

async function saveTicketDb() {
  await writeFile(ticketDbFileUrl, JSON.stringify(ticketDb, null, 2), "utf8");
}

function getApplyCooldownUntil(userId) {
  const v = applyCooldowns?.[userId];
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function formatDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function assertConfig() {
  if (!config?.token || config.token === "PASTE_YOUR_TOKEN_HERE") {
    throw new Error("Config mancante: inserisci il token in src/config.js");
  }
  if (!config?.verifyroleid) {
    throw new Error("Config mancante: inserisci verifyroleid in src/config.js");
  }
  if (!config?.verifybanner) {
    throw new Error("Config mancante: inserisci verifybanner in src/config.js");
  }
  if (!config?.rulesbanner) {
    throw new Error("Config mancante: inserisci rulesbanner in src/config.js");
  }
  if (!config?.ticketbanner) {
    throw new Error("Config mancante: inserisci ticketbanner in src/config.js");
  }
  if (!config?.applybanner) {
    throw new Error("Config mancante: inserisci applybanner in src/config.js");
  }
  if (!config?.supportcategoryid) {
    throw new Error("Config mancante: inserisci supportcategoryid in src/config.js");
  }
  if (!config?.buycategoryid) {
    throw new Error("Config mancante: inserisci buycategoryid in src/config.js");
  }
  if (!config?.graphicscategoryid) {
    throw new Error("Config mancante: inserisci graphicscategoryid in src/config.js");
  }
  if (!config?.rolescategoryid) {
    throw new Error("Config mancante: inserisci rolescategoryid in src/config.js");
  }
  if (!config?.staffroleid) {
    throw new Error("Config mancante: inserisci staffroleid in src/config.js");
  }
  if (!config?.ticketlogchannelid) {
    throw new Error("Config mancante: inserisci ticketlogchannelid in src/config.js");
  }
  if (!config?.welcomechannelid) {
    throw new Error("Config mancante: inserisci welcomechannelid in src/config.js");
  }
  if (!config?.applyreviewchannelid) {
    throw new Error("Config mancante: inserisci applyreviewchannelid in src/config.js");
  }
  if (!config?.applyroleacceptedid) {
    throw new Error("Config mancante: inserisci applyroleacceptedid in src/config.js");
  }
  if (!config?.applyroledeniedid) {
    throw new Error("Config mancante: inserisci applyroledeniedid in src/config.js");
  }
}

function formatTicketDate(date) {
  const d = String(date.getDate()).padStart(2, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const y = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${d}/${m}/${y} at ${hh}:${mm}`;
}

function getTicketCategoryConfig(value) {
  const categories = {
    support: { label: "Support", categoryId: config.supportcategoryid },
    buy: { label: "Buy", categoryId: config.buycategoryid },
    graphics: { label: "Graphics", categoryId: config.graphicscategoryid },
    roles: { label: "Roles", categoryId: config.rolescategoryid }
  };
  return categories[value] ?? null;
}

function getTicketOwnerIdFromTopic(topic) {
  if (!topic) return null;
  const match = /ticketOwner=(\d{10,})/i.exec(topic);
  return match?.[1] ?? null;
}

function escapeHtml(input) {
  return String(input)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function fetchChannelMessages(channel, limit = 1000) {
  const collected = [];
  let lastId = null;
  while (collected.length < limit) {
    const batch = await channel.messages.fetch({ limit: 100, ...(lastId ? { before: lastId } : {}) });
    if (!batch.size) break;
    collected.push(...batch.values());
    lastId = batch.last().id;
  }
  collected.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
  return collected;
}

function buildDiscordHtmlTranscript({ guildName, channelName, messages }) {
  const header = `${escapeHtml(guildName ?? "Discord")} • #${escapeHtml(channelName ?? "ticket")}`;
  const body = messages
    .map((m) => {
      const author = escapeHtml(m.author?.tag ?? "Unknown");
      const time = escapeHtml(formatTicketDate(new Date(m.createdTimestamp)));
      const content = escapeHtml(m.content ?? "");
      const attachments = [...m.attachments.values()]
        .map((a) => `<a href="${escapeHtml(a.url)}">${escapeHtml(a.name ?? "attachment")}</a>`)
        .join(" ");
      const extra = attachments ? `<div class="attachments">${attachments}</div>` : "";
      return `<div class="msg"><div class="meta"><span class="author">${author}</span><span class="time">${time}</span></div><div class="content">${content || "&nbsp;"}</div>${extra}</div>`;
    })
    .join("\n");

  return `<!doctype html><html><head><meta charset="utf-8" /><title>${header}</title><style>
body{background:#0b0d10;color:#e6e6e6;font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;margin:0;padding:24px}
.wrap{max-width:1100px;margin:0 auto}
.title{font-weight:700;font-size:18px;margin:0 0 12px 0;color:#fff}
.msg{padding:10px 12px;border:1px solid #1d232b;border-radius:10px;margin:10px 0;background:#0f1318}
.meta{display:flex;gap:10px;align-items:baseline;margin-bottom:6px}
.author{font-weight:700;color:#f2f2f2}
.time{font-size:12px;color:#9aa4af}
.content{white-space:pre-wrap;word-wrap:break-word}
.attachments{margin-top:8px;font-size:12px}
.attachments a{color:#7fb3ff;text-decoration:none}
.attachments a:hover{text-decoration:underline}
</style></head><body><div class="wrap"><div class="title">${header}</div>${body}</div></body></html>`;
}

async function sendTranscript({ interaction, channel, ownerId, actionLabel }) {
  const messages = await fetchChannelMessages(channel, 1000);
  const html = buildDiscordHtmlTranscript({
    guildName: interaction.guild?.name,
    channelName: channel.name,
    messages
  });

  const attachment = new AttachmentBuilder(Buffer.from(html, "utf8"), { name: "discord.html" });

  try {
    const logChannel = await interaction.guild?.channels.fetch(config.ticketlogchannelid);
    if (logChannel?.isTextBased()) {
      await logChannel.send({
        content: `Transcript (${actionLabel}) • <#${channel.id}> • owner <@${ownerId ?? "0"}>`,
        files: [attachment]
      });
    }
  } catch {}

  if (ownerId) {
    try {
      const user = await interaction.client.users.fetch(ownerId);
      await user.send({
        content: `Here is the transcript for your ticket (${actionLabel}): #${channel.name}`,
        files: [attachment]
      });
    } catch {}
  }
}

function buildVerificationComponentsV2() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(config.verifybuttonid)
      .setStyle(ButtonStyle.Secondary)
      .setEmoji("<:wadewhite:1526036636670890178>")
      .setLabel("Verify")
  );

  const container = new ContainerBuilder()
    .setAccentColor(0x2b2d31)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems((item) =>
        item.setURL(config.verifybanner).setDescription("verify banner")
      )
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent("# <:wadeorange:1526037434201149461> Verify | Wash Dev")
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        "<:wadearrow:1526038069659045998>Verificati cliccando il pulsante qua sotto per avere l’accesso a tutti i canali!"
      )
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addActionRowComponents(row);

  return [container];
}

function buildRulesComponentsV2({ guildId }) {
  const arrow = "<:wadearrow:1526038069659045998>";
  const logo = "<:wadewhite:1526036636670890178>";
  const rules = [
    "Respect Discord's Terms of Service in all interactions.",
    "Mass posting and disruptive behavior are forbidden.",
    "Harassment and toxic commentary will not be accepted.",
    "Creating alt accounts to bypass bans leads to permanent removal.",
    "Products developed by Wash may contain our branding in accordance with our internal policies.",
    "Distribution of harmful code will result in immediate termination.",
    "For custom-requested scripts, removal of the Wash branding is available as an additional paid service.",
    "No refunds of any kind are provided for purchases or services.",
    "You are responsible for securing your server, backups, and account credentials.",
    "Wash is not responsible for lost or stolen access and no refunds will be issued in such cases."
  ];

  const rulesContainer = new ContainerBuilder()
    .setAccentColor(0x2b2d31)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems((item) =>
        item.setURL(config.rulesbanner).setDescription("rules banner")
      )
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`# <:wadeorange:1526037434201149461> ToS | Wash Dev`)
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(rules.map((line) => `${arrow} ${line}`).join("\n"))
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent("© 2026 Wash. All rights reserved.")
    );

  const supportUrl = `https://discord.com/channels/${guildId}/${config.supportticketchannelid}`;

  const supportSection = new SectionBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**<:wadeorange:1526037434201149461> Looking for support?**\nStart a ticket to get assistance!`
      )
    )
    .setButtonAccessory(
      new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(supportUrl).setLabel("Open Ticket")
    );

  const supportContainer = new ContainerBuilder()
    .setAccentColor(0x2b2d31)
    .addSectionComponents(supportSection);

  return [rulesContainer, supportContainer];
}

function buildTicketPanelComponentsV2() {
  const arrow = "<:wadearrow:1526038069659045998>";
  const logo = "<:wadeorange:1526037434201149461>";

  const content = `# <:wadeorange:1526037434201149461> Ticket | Wash Dev
Thank you for contacting **Wash** support. Use this interface to
reach out __directly__ to **our** help desk.
Please **choose your __topic__** via the **selector below**

-# ${arrow} Open tickets **only for real issues**.
-# ${arrow} Avoid **spam or duplicate requests**.
-# ${arrow} Be **clear and respectful** in your messages.`;

  const footer = "-# © 2026 Wash. All rights reserved.";

  const select = new StringSelectMenuBuilder()
    .setCustomId(config.ticketpanelselectid)
    .setPlaceholder("Service Center - Selection")
    .addOptions(
      {
        label: "Support",
        value: "support",
        description: "Open a support ticket for general inquiries and questions",
        emoji: arrow
      },
      {
        label: "Buy",
        value: "buy",
        description: "Open a ticket for purchasing products",
        emoji: arrow
      },
      {
        label: "Graphics",
        value: "graphics",
        description: "Open a graphics ticket for requesting a custom design",
        emoji: arrow
      },
      {
        label: "Roles",
        value: "roles",
        description: "Open a ticket to redeem your role",
        emoji: arrow
      }
    );

  const row = new ActionRowBuilder().addComponents(select);

  const container = new ContainerBuilder()
    .setAccentColor(0x2b2d31)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems((item) =>
        item.setURL(config.ticketbanner).setDescription("ticket banner")
      )
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(content))
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(footer))
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(false).setSpacing(SeparatorSpacingSize.Small)
    )
    .addActionRowComponents(row);

  return [container];
}

function buildApplyComponentsV2() {
  const arrow = "<:wadearrow:1526038069659045998>";
  const bannerUrl = config.applybanner?.trim() ? config.applybanner.trim() : config.ticketbanner;

  const content = `<:wadeorange:1526037434201149461> Vuoi candidarti su Wash Dev come Developer, Grafico, o Support? Compila il modulo qui sotto, e attendi la tua risposta!`;

  const select = new StringSelectMenuBuilder()
    .setCustomId(config.applypanelselectid)
    .setPlaceholder("Apply - Selection")
    .addOptions(
      { label: "Developer", value: "developer", description: "Apply as Developer", emoji: arrow },
      { label: "Grafico", value: "grafico", description: "Apply as Graphic Designer", emoji: arrow },
      { label: "Support", value: "support", description: "Apply as Support", emoji: arrow }
    );

  const row = new ActionRowBuilder().addComponents(select);

  const container = new ContainerBuilder()
    .setAccentColor(0x2b2d31)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems((item) => item.setURL(bannerUrl).setDescription("apply banner"))
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(content))
    .addActionRowComponents(row);

  return [container];
}

function getApplyLabel(type) {
  const labels = {
    developer: "Developer",
    grafico: "Grafico",
    support: "Support"
  };
  return labels[type] ?? type;
}

function buildApplyDecisionRow({ type, userId, disabled = false }) {
  const accept = new ButtonBuilder()
    .setCustomId(`apply_accept:${type}:${userId}`)
    .setStyle(ButtonStyle.Secondary)
    .setLabel("Accept")
    .setDisabled(disabled);

  const reject = new ButtonBuilder()
    .setCustomId(`apply_reject:${type}:${userId}`)
    .setStyle(ButtonStyle.Secondary)
    .setLabel("Reject")
    .setDisabled(disabled);

  return new ActionRowBuilder().addComponents(accept, reject);
}

function isStaffMember(member) {
  if (!member || !("roles" in member)) return false;
  return (
    member.permissions?.has(PermissionFlagsBits.Administrator) ||
    member.permissions?.has(PermissionFlagsBits.ManageRoles) ||
    member.roles.cache?.has(config.staffroleid)
  );
}

function buildTicketChannelComponentsV2({ userId, categoryLabel, reason, dateText }) {
  const arrow = "<:wadearrow:1526038069659045998>";
  const content = `**Hey**, <@${userId}>, Welcome to Wash Support!.
Our Support Team **will help you soon**. Do not **mention** or **spam** Support Members, this will be a penalties. **Be patient and descrive tour issue clearly.**

**User**
<@${userId}>

**Date**
${dateText}

**Category**
${categoryLabel}

**Reason**
${reason}`;

  const actions = new StringSelectMenuBuilder()
    .setCustomId(config.ticketactionsselectid)
    .setPlaceholder("Ticket - Actions")
    .addOptions(
      { label: "Notify", value: "notify", description: "Ping staff (staff only)", emoji: arrow },
      { label: "Close", value: "close", description: "Close this ticket", emoji: arrow }
    );

  const row = new ActionRowBuilder().addComponents(actions);

  const container = new ContainerBuilder()
    .setAccentColor(0x2b2d31)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems((item) =>
        item.setURL(config.ticketbanner).setDescription("ticket banner")
      )
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(content))
    .addActionRowComponents(row);

  return [container];
}

async function registerCommands({ token, applicationId, guildId }) {
  const commands = [
    new SlashCommandBuilder()
      .setName("verification")
      .setDescription("Invia il pannello di verifica")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .toJSON(),
    new SlashCommandBuilder()
      .setName("rules")
      .setDescription("Invia il pannello delle regole")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .toJSON(),
    new SlashCommandBuilder()
      .setName("panel")
      .setDescription("Invia il pannello ticket")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .toJSON(),
    new SlashCommandBuilder()
      .setName("apply")
      .setDescription("Invia il pannello candidature")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .toJSON(),
    new SlashCommandBuilder()
      .setName("messaggio")
      .setDescription("Invia un messaggio nel canale")
      .addStringOption((option) =>
        option.setName("testo").setDescription("Testo da inviare").setRequired(true)
      )
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .toJSON()
  ];

  const rest = new REST({ version: "10" }).setToken(token);
  if (guildId) {
    await rest.put(Routes.applicationGuildCommands(applicationId, guildId), {
      body: commands
    });
    return;
  }

  await rest.put(Routes.applicationCommands(applicationId), { body: commands });
}

assertConfig();

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers]
});

client.on(Events.GuildMemberAdd, async (member) => {
  try {
    const channel = await member.guild.channels.fetch(config.welcomechannelid);
    if (!channel?.isTextBased()) return;
    await channel.send(
      `<@${member.user.id}> Welcome to Wash Deb <:wadeorange:1526037434201149461>`
    );
  } catch {}
});

client.once(Events.ClientReady, async () => {
  await loadApplyCooldowns();
  await loadApplyDecisions();
  await loadTicketDb();

  client.user.setPresence({
    status: "idle",
    activities: [{ name: "Made by uarecopycat", type: ActivityType.Watching }]
  });

  const verifyRoleId = getVerifyRoleId();
  const requestedGuildId = config.serverid?.trim() ? config.serverid.trim() : null;
  let guildId = null;

  if (requestedGuildId) {
    if (requestedGuildId === verifyRoleId) {
      console.error(
        `Config errata: serverid (${requestedGuildId}) sembra l'ID del ruolo di verifica. Metti l'ID del server (guild).`
      );
    } else {
      try {
        await client.guilds.fetch(requestedGuildId);
        guildId = requestedGuildId;
      } catch {
        console.error(
          `Il bot non ha accesso alla guild ${requestedGuildId}. Controlla che sia l'ID del server e che il bot sia dentro al server con scope applications.commands. Registro globalmente.`
        );
      }
    }
  }

  try {
    await registerCommands({
      token: config.token,
      applicationId: client.user.id,
      guildId
    });
    console.log(
      `Connesso come ${client.user.tag}. Comandi registrati ${
        guildId ? `per la guild ${guildId}` : "globalmente"
      }.`
    );
  } catch (err) {
    console.error("Errore registrazione comandi:", err);
    if (guildId) {
      try {
        await registerCommands({
          token: config.token,
          applicationId: client.user.id,
          guildId: null
        });
        console.log(
          `Fallback: comandi registrati globalmente (la propagazione può richiedere un po').`
        );
      } catch (fallbackErr) {
        console.error("Errore registrazione comandi (fallback):", fallbackErr);
      }
    }
  }
});

client.on("interactionCreate", async (interaction) => {
  try {
    if (
      interaction.type === InteractionType.ApplicationCommand &&
      interaction.isChatInputCommand()
    ) {
      if (
        interaction.commandName !== "verification" &&
        interaction.commandName !== "rules" &&
        interaction.commandName !== "panel" &&
        interaction.commandName !== "apply" &&
        interaction.commandName !== "messaggio"
      ) {
        return;
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const channel = interaction.channel;
      if (!channel || !channel.isTextBased()) {
        await interaction.editReply("Canale non valido.");
        return;
      }

      if (interaction.commandName === "verification") {
        await channel.send({
          components: buildVerificationComponentsV2(),
          flags: MessageFlags.IsComponentsV2
        });
      }

      if (interaction.commandName === "rules") {
        if (!interaction.inGuild() || !interaction.guildId) {
          await interaction.editReply("Questo comando funziona solo in un server.");
          return;
        }

        await channel.send({
          components: buildRulesComponentsV2({ guildId: interaction.guildId }),
          flags: MessageFlags.IsComponentsV2
        });
      }

      if (interaction.commandName === "panel") {
        await channel.send({
          components: buildTicketPanelComponentsV2(),
          flags: MessageFlags.IsComponentsV2
        });
      }

      if (interaction.commandName === "apply") {
        await channel.send({
          components: buildApplyComponentsV2(),
          flags: MessageFlags.IsComponentsV2
        });
      }

      if (interaction.commandName === "messaggio") {
        const testo = interaction.options.getString("testo", true);
        await channel.send({ content: testo });
      }

      await interaction.deleteReply();
      return;
    }

    if (interaction.isStringSelectMenu()) {
      if (!interaction.inGuild() || !interaction.guild) {
        await interaction.reply({
          content: "Questo menu funziona solo in un server.",
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      if (interaction.customId === config.applypanelselectid) {
        const selected = interaction.values?.[0] ?? null;
        if (!selected) return;

        const until = getApplyCooldownUntil(interaction.user.id);
        if (until && until > Date.now()) {
          await interaction.reply({
            content: `You can't apply right now. Try again in ${formatDuration(until - Date.now())}.`,
            flags: MessageFlags.Ephemeral
          });
          return;
        }

        const label = getApplyLabel(selected);

        const modal = new ModalBuilder()
          .setCustomId(`apply_form:${selected}`)
          .setTitle(`Apply - ${label}`);

        const realName = new TextInputBuilder()
          .setCustomId("apply_realname")
          .setLabel("Nome Reale")
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(60);

        const age = new TextInputBuilder()
          .setCustomId("apply_age")
          .setLabel("Età")
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(3);

        const why = new TextInputBuilder()
          .setCustomId("apply_why")
          .setLabel("Perchè vuoi applicarti")
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(500);

        const experience = new TextInputBuilder()
          .setCustomId("apply_experience")
          .setLabel("Che esperienze hai?")
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(800);

        const about = new TextInputBuilder()
          .setCustomId("apply_about")
          .setLabel("Parlami di te e del tuo settore")
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(800);

        modal.addComponents(
          new ActionRowBuilder().addComponents(realName),
          new ActionRowBuilder().addComponents(age),
          new ActionRowBuilder().addComponents(why),
          new ActionRowBuilder().addComponents(experience),
          new ActionRowBuilder().addComponents(about)
        );
        await interaction.showModal(modal);
        return;
      }

      if (interaction.customId === config.ticketpanelselectid) {
        const selected = interaction.values?.[0] ?? null;
        if (!selected) return;

        const category = getTicketCategoryConfig(selected);
        if (!category) {
          await interaction.reply({
            content: "Categoria non valida.",
            flags: MessageFlags.Ephemeral
          });
          return;
        }

        const modal = new ModalBuilder()
          .setCustomId(`${config.ticketreasonmodalprefix}${selected}`)
          .setTitle(`Ticket - ${category.label}`);

        const reasonInput = new TextInputBuilder()
          .setCustomId(config.ticketreasoninputid)
          .setLabel("Reason")
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(500);

        modal.addComponents(new ActionRowBuilder().addComponents(reasonInput));
        await interaction.showModal(modal);
        return;
      }

      if (interaction.customId === config.ticketactionsselectid) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const action = interaction.values?.[0] ?? null;
        if (!action) return;

        const member = interaction.member;
        const isStaff =
          member &&
          "roles" in member &&
          (member.permissions?.has(PermissionFlagsBits.Administrator) ||
            member.roles.cache?.has(config.staffroleid));

        const ownerId = getTicketOwnerIdFromTopic(interaction.channel?.topic ?? null);
        const isOwner = ownerId && ownerId === interaction.user.id;

        if (action === "notify") {
          if (!isStaff) {
            await interaction.editReply("Solo lo staff può usare questa azione.");
            return;
          }
          await interaction.channel?.send({
            content: `<@&${config.staffroleid}> support notification requested for <#${interaction.channelId}>`
          });
          if (ownerId) {
            try {
              const user = await interaction.client.users.fetch(ownerId);
              await user.send(
                `A support notification has been requested for your ticket: <#${interaction.channelId}>. Please wait patiently for a response.`
              );
            } catch {}
          }
          await interaction.editReply("Notifica inviata.");
          return;
        }

        if (action === "close") {
          if (!isStaff && !isOwner) {
            await interaction.editReply("Non puoi chiudere questo ticket.");
            return;
          }

          const channel = interaction.channel;
          if (!channel || !("messages" in channel)) {
            await interaction.editReply("Canale non valido.");
            return;
          }

          await sendTranscript({
            interaction,
            channel,
            ownerId,
            actionLabel: "close"
          });

          try {
            const rec = ticketDb?.[interaction.channelId];
            if (rec && !rec.closedAt) {
              rec.closedAt = Date.now();
              rec.closedBy = interaction.user.id;
              await saveTicketDb().catch(() => {});
            }
          } catch {}

          await interaction.editReply("Ticket chiuso.");
          try {
            await interaction.channel?.send({ content: "Ticket chiuso." });
          } catch {}

          if ("delete" in channel) {
            setTimeout(() => channel.delete().catch(() => {}), 3000);
          }
          return;
        }

        await interaction.editReply("Azione non valida.");
        return;
      }

      return;
    }

    if (interaction.isModalSubmit()) {
      if (interaction.customId.startsWith("apply_form:")) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const selected = interaction.customId.slice("apply_form:".length);
        const label = getApplyLabel(selected);

        const realName = interaction.fields.getTextInputValue("apply_realname")?.trim() ?? "";
        const age = interaction.fields.getTextInputValue("apply_age")?.trim() ?? "";
        const why = interaction.fields.getTextInputValue("apply_why")?.trim() ?? "";
        const experience = interaction.fields.getTextInputValue("apply_experience")?.trim() ?? "";
        const about = interaction.fields.getTextInputValue("apply_about")?.trim() ?? "";

        try {
          const reviewChannel = await interaction.guild?.channels.fetch(config.applyreviewchannelid);
          if (reviewChannel?.isTextBased()) {
            const container = new ContainerBuilder()
              .setAccentColor(0x2b2d31)
              .addMediaGalleryComponents(
                new MediaGalleryBuilder().addItems((item) =>
                  item.setURL(config.applybanner).setDescription("apply banner")
                )
              )
              .addSeparatorComponents(
                new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
              )
              .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(
                  `# <:wadeorange:1526037434201149461> New Application • ${label}`
                )
              )
              .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(
                  `**User**\n<@${interaction.user.id}> (${interaction.user.id})\n\n**Nome Reale**\n${realName || "-"}\n\n**Età**\n${age || "-"}\n\n**Perchè vuoi applicarti**\n${why || "-"}\n\n**Che esperienze hai?**\n${experience || "-"}\n\n**Parlami di te e del tuo settore**\n${about || "-"}`
                )
              )
              .addSeparatorComponents(
                new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
              )
              .addTextDisplayComponents(
                new TextDisplayBuilder().setContent("-# © 2026 Wash. All rights reserved.")
              )
              .addSeparatorComponents(
                new SeparatorBuilder().setDivider(false).setSpacing(SeparatorSpacingSize.Small)
              )
              .addActionRowComponents(buildApplyDecisionRow({ type: selected, userId: interaction.user.id }));

            await reviewChannel.send({
              components: [container],
              flags: MessageFlags.IsComponentsV2
            });
          }
        } catch {}

        await interaction.editReply("Application submitted. Please wait for a response.");
        return;
      }

      if (!interaction.customId.startsWith(config.ticketreasonmodalprefix)) return;
      if (!interaction.inGuild() || !interaction.guild) {
        await interaction.reply({
          content: "Questo menu funziona solo in un server.",
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      const selected = interaction.customId.slice(config.ticketreasonmodalprefix.length);
      const category = getTicketCategoryConfig(selected);
      if (!category) {
        await interaction.reply({
          content: "Categoria non valida.",
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      const reasonRaw = interaction.fields.getTextInputValue(config.ticketreasoninputid);
      const reason = reasonRaw?.trim() ? reasonRaw.trim() : "No reason provided.";

      const username = interaction.user.username
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
        .slice(0, 12);
      const suffix = String(Math.floor(Math.random() * 9000) + 1000);
      const channelName = `ticket-${username || "user"}-${suffix}`;

      const ticketChannel = await interaction.guild.channels.create({
        name: channelName,
        type: ChannelType.GuildText,
        parent: category.categoryId,
        topic: `ticketOwner=${interaction.user.id};category=${selected}`,
        permissionOverwrites: [
          { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          {
            id: interaction.user.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.ReadMessageHistory,
              PermissionFlagsBits.AttachFiles,
              PermissionFlagsBits.EmbedLinks
            ]
          },
          {
            id: config.staffroleid,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.ReadMessageHistory,
              PermissionFlagsBits.ManageChannels,
              PermissionFlagsBits.AttachFiles,
              PermissionFlagsBits.EmbedLinks
            ]
          }
        ]
      });

      const dateText = formatTicketDate(new Date());
      await ticketChannel.send({
        components: buildTicketChannelComponentsV2({
          userId: interaction.user.id,
          categoryLabel: category.label,
          reason,
          dateText
        }),
        flags: MessageFlags.IsComponentsV2
      });

      try {
        ticketDb[ticketChannel.id] = {
          guildId: interaction.guildId,
          ownerId: interaction.user.id,
          category: selected,
          createdAt: Date.now(),
          closedAt: null,
          closedBy: null
        };
        await saveTicketDb().catch(() => {});
      } catch {}

      await interaction.reply({
        content: `Ticket creato: <#${ticketChannel.id}>`,
        flags: MessageFlags.Ephemeral
      });
      return;
    }

    if (!interaction.isButton()) return;

    if (
      interaction.customId.startsWith("apply_accept:") ||
      interaction.customId.startsWith("apply_reject:")
    ) {
      if (!interaction.inGuild() || !interaction.guild) {
        await interaction.reply({
          content: "This button works only in a server.",
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      if (!isStaffMember(interaction.member)) {
        await interaction.reply({
          content: "Staff only.",
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const [action, type, userId] = interaction.customId.split(":");

      const targetMember = await interaction.guild.members.fetch(userId).catch(() => null);
      if (!targetMember) {
        await interaction.editReply("User not found in this server.");
        return;
      }

      if (action === "apply_accept") {
        try {
          await targetMember.roles.remove(config.applyroledeniedid).catch(() => {});
          await targetMember.roles.add(config.applyroleacceptedid);
          delete applyCooldowns[userId];
          await saveApplyCooldowns().catch(() => {});
            applyDecisions[userId] = {
              status: "accepted",
              type,
              decidedAt: Date.now(),
              decidedBy: interaction.user.id
            };
            await saveApplyDecisions().catch(() => {});
        } catch {
          await interaction.editReply("Failed to assign roles.");
          return;
        }

        try {
          const supportUrl = `https://discord.com/channels/${interaction.guild.id}/${config.supportticketchannelid}`;
          await targetMember.user.send(
            `Your application has been accepted.\nPlease open a ticket to proceed: ${supportUrl}`
          );
        } catch {}

        try {
          await interaction.message?.edit({
            components: [buildApplyDecisionRow({ type, userId, disabled: true })]
          });
        } catch {}

        await interaction.editReply(`Accepted. DM sent to <@${userId}>.`);
        return;
      }

      if (action === "apply_reject") {
        const until = Date.now() + APPLY_COOLDOWN_MS;
        try {
          await targetMember.roles.remove(config.applyroleacceptedid).catch(() => {});
          await targetMember.roles.add(config.applyroledeniedid);
          applyCooldowns[userId] = until;
          await saveApplyCooldowns().catch(() => {});
            applyDecisions[userId] = {
              status: "rejected",
              type,
              decidedAt: Date.now(),
              decidedBy: interaction.user.id,
              cooldownUntil: until
            };
            await saveApplyDecisions().catch(() => {});
        } catch {
          await interaction.editReply("Failed to reject application.");
          return;
        }

        try {
          const unix = Math.floor(until / 1000);
          await targetMember.user.send(
            `Your application has been rejected.\nYou can apply again in 7 days: <t:${unix}:R>.`
          );
        } catch {}

        try {
          await interaction.message?.edit({
            components: [buildApplyDecisionRow({ type, userId, disabled: true })]
          });
        } catch {}

        await interaction.editReply(`Rejected. DM sent to <@${userId}>.`);
        return;
      }

      await interaction.editReply("Invalid action.");
      return;
    }

    if (interaction.customId !== config.verifybuttonid) return;

    if (!interaction.inGuild()) {
      await interaction.reply({
        content: "Questo bottone funziona solo in un server.",
        flags: MessageFlags.Ephemeral
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const verifyRoleId = getVerifyRoleId();
    const role = await interaction.guild.roles.fetch(verifyRoleId);
    if (!role) {
      await interaction.editReply("Ruolo non trovato.");
      return;
    }

    const member = interaction.member;
    if (!member || !("roles" in member)) {
      await interaction.editReply("Impossibile leggere i ruoli del membro.");
      return;
    }

    if (member.roles.cache?.has(verifyRoleId)) {
      await interaction.editReply("Sei già verificato.");
      return;
    }

    await member.roles.add(verifyRoleId);
    await interaction.editReply("Verificato con successo.");

    try {
      const logChannel = await interaction.guild.channels.fetch(config.verifylogchannelid);
      if (logChannel?.isTextBased()) {
        await logChannel.send({
          content: `✅ Verificato: <@${interaction.user.id}> | ruolo <@&${verifyRoleId}>`
        });
      }
    } catch {}
  } catch (err) {
    console.error("Errore interactionCreate:", err);
    if (isDiscordApiErrorCode(err, 10062)) return;
    if (interaction.isRepliable()) {
      try {
        if (interaction.deferred || interaction.replied) {
          await interaction.editReply({ content: "Errore durante la verifica." });
        } else {
          await interaction.reply({
            content: "Errore durante la verifica.",
            flags: MessageFlags.Ephemeral
          });
        }
      } catch (replyErr) {
        if (!isDiscordApiErrorCode(replyErr, 10062)) {
          console.error("Errore risposta interactionCreate:", replyErr);
        }
      }
    }
  }
});

client.login(config.token);
