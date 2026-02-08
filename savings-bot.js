// savings-bot.js - Discord Savings Tracker Bot (From Scratch)
// Features: Goal tracking, adds, stats, reminders, persistence, always-active with PM2

require('dotenv').config(); // Loads BOT_TOKEN from .env
const { Client, GatewayIntentBits, EmbedBuilder } = require('discord.js');
const fs = require('fs');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

// Configuration (update USER_ID and CHANNEL_ID if needed)
const CONFIG = {
  BOT_TOKEN: process.env.BOT_TOKEN,
  CHANNEL_ID: '1459861077927133388', // Your specific channel
  USER_ID: '630805859911335977', // Your user ID for pings
  REMINDER_ENABLED: true,
  REMINDER_INTERVAL_HOURS: 1,
};

// Data persistence file
const DATA_FILE = 'savings.json';

// Default savings data
let savingsData = {
  currentAmount: 0,
  goalAmount: 0,
  savingFor: null,
  months: 0,
  startDate: null,
  hasActiveGoal: false,
  completedGoals: [],
};

// Load data from JSON file if exists
function loadData() {
  if (fs.existsSync(DATA_FILE)) {
    try {
      const data = fs.readFileSync(DATA_FILE, 'utf8');
      savingsData = JSON.parse(data);
      console.log('✅ Loaded savings data from savings.json');
    } catch (error) {
      console.error('Error loading data:', error);
      console.log('Starting with default data');
    }
  } else {
    console.log('No savings.json found, starting fresh');
  }
}

// Save data to JSON file
function saveData() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(savingsData, null, 2), 'utf8');
    console.log('💾 Saved savings data');
  } catch (error) {
    console.error('Error saving data:', error);
  }
}

// Calculate stats
function calculateStats() {
  if (!savingsData.hasActiveGoal) return null;
  const { currentAmount, goalAmount, months, startDate, savingFor } = savingsData;
  const amountLeft = Math.max(0, goalAmount - currentAmount);
  const percentage = goalAmount > 0 ? Math.min(100, (currentAmount / goalAmount) * 100) : 0;
  const daysElapsed = Math.floor((Date.now() - startDate) / (86400000)); // 24*60*60*1000
  const totalDays = months * 30;
  const daysRemaining = Math.max(0, totalDays - daysElapsed);
  const perDay = daysRemaining > 0 ? amountLeft / daysRemaining : 0;
  return { currentAmount, goalAmount, amountLeft, percentage, perDay, perWeek: perDay * 7, perMonth: perDay * 30, daysRemaining, savingFor };
}

// Create stats embed
function createStatsEmbed(stats) {
  const progressBar = '█'.repeat(Math.floor(stats.percentage / 5)) + '░'.repeat(20 - Math.floor(stats.percentage / 5));
  return new EmbedBuilder()
    .setTitle('💰 Savings Tracker')
    .setDescription(`**Saving for:** ${stats.savingFor}`)
    .setColor(0x344703) // Valid dark green
    .addFields(
      { name: '📊 Progress', value: `$${stats.currentAmount.toFixed(2)} / $${stats.goalAmount.toFixed(2)} (${stats.percentage.toFixed(1)}%)\n${progressBar}`, inline: false },
      { name: '💵 Amount Left', value: `$${stats.amountLeft.toFixed(2)}`, inline: true },
      { name: '📅 Days Remaining', value: `${stats.daysRemaining} days`, inline: true },
      { name: '📈 Required Savings', value: `**Per Day:** $${stats.perDay.toFixed(2)}\n**Per Week:** $${stats.perWeek.toFixed(2)}\n**Per Month:** $${stats.perMonth.toFixed(2)}`, inline: false }
    )
    .setTimestamp()
    .setFooter({ text: 'Last updated' });
}

// Bot ready: Load data and start reminders
client.on('ready', () => {
  loadData();
  console.log(`✅ Logged in as ${client.user.tag}`);
  if (CONFIG.REMINDER_ENABLED) {
    startReminders();
    console.log(`🔔 Reminders enabled every ${CONFIG.REMINDER_INTERVAL_HOURS} hour(s)`);
  }
});

// Start reminder interval
function startReminders() {
  setInterval(async () => {
    if (!savingsData.hasActiveGoal) return;
    const channel = client.channels.cache.get(CONFIG.CHANNEL_ID);
    if (!channel) return console.error('Channel not found');
    const stats = calculateStats();
    if (!stats) return;
    const messages = [
      `💰 Hey <@${CONFIG.USER_ID}>! Add today's savings: $${stats.perDay.toFixed(2)}/day needed!`,
      `🔔 <@${CONFIG.USER_ID}> Reminder: $${stats.amountLeft.toFixed(2)} left for ${stats.savingFor}!`,
      `📈 <@${CONFIG.USER_ID}> You're ${stats.percentage.toFixed(1)}% done! Keep it up!`,
    ];
    const msg = messages[Math.floor(Math.random() * messages.length)];
    try {
      await channel.send(msg);
      console.log('🔔 Sent reminder');
    } catch (error) {
      console.error('Reminder error:', error);
    }
  }, CONFIG.REMINDER_INTERVAL_HOURS * 3600000); // hours to ms
}

// Message handler
client.on('messageCreate', async (message) => {
  if (message.author.bot || message.channelId !== CONFIG.CHANNEL_ID) return;
  const content = message.content.toLowerCase().trim();

  if (content.startsWith('!newgoal ')) {
    if (savingsData.hasActiveGoal && savingsData.currentAmount > 0) return message.reply('❌ Complete or reset current goal first.');
    const parts = content.slice(9).split(' ');
    const goalAmount = parseFloat(parts[0]);
    const months = parseInt(parts[1]);
    const savingFor = parts.slice(2).join(' ') || 'My Goal';
    if (isNaN(goalAmount) || goalAmount <= 0 || isNaN(months) || months <= 0) return message.reply('❌ Format: !newgoal 5000 6 Laptop');
    Object.assign(savingsData, { goalAmount, months, savingFor, startDate: Date.now(), currentAmount: 0, hasActiveGoal: true });
    saveData();
    const stats = calculateStats();
    return message.reply({ content: '✅ New goal created!', embeds: [createStatsEmbed(stats)] });
  }

  if (content === '!deletegoal') {
    if (!savingsData.hasActiveGoal) return message.reply('❌ No active goal.');
    if (savingsData.currentAmount > 0) return message.reply('❌ Reset first if savings > 0.');
    const goalName = savingsData.savingFor;
    Object.assign(savingsData, { currentAmount: 0, goalAmount: 0, savingFor: null, months: 0, startDate: null, hasActiveGoal: false });
    saveData();
    return message.reply(`✅ Deleted "${goalName}".`);
  }

  if (content === '!complete') {
    if (!savingsData.hasActiveGoal) return message.reply('❌ No active goal.');
    savingsData.completedGoals.push({
      savingFor: savingsData.savingFor,
      goalAmount: savingsData.goalAmount,
      finalAmount: savingsData.currentAmount,
      completedDate: Date.now(),
      achieved: savingsData.currentAmount >= savingsData.goalAmount,
    });
    const achieved = savingsData.currentAmount >= savingsData.goalAmount;
    const embed = new EmbedBuilder()
      .setTitle(achieved ? '🎉 Completed!' : '✅ Marked Complete')
      .setDescription(savingsData.savingFor)
      .setColor(achieved ? 0x00FF00 : 0xFFA500)
      .addFields({ name: 'Final', value: `$${savingsData.currentAmount.toFixed(2)}`, inline: true }, { name: 'Status', value: achieved ? '🏆 Achieved' : '📝 Archived', inline: true })
      .setTimestamp();
    Object.assign(savingsData, { currentAmount: 0, goalAmount: 0, savingFor: null, months: 0, startDate: null, hasActiveGoal: false });
    saveData();
    return message.reply({ content: achieved ? '🎊 Congrats!' : '✅ Archived!', embeds: [embed] });
  }

  if (content === '!goals') {
    if (!savingsData.completedGoals.length) return message.reply('📋 No completed goals.');
    const embed = new EmbedBuilder().setTitle('📜 History').setColor(0x344703);
    savingsData.completedGoals.forEach((g, i) => {
      const date = new Date(g.completedDate).toLocaleDateString();
      embed.addFields({ name: `${i + 1}. ${g.savingFor}`, value: `${g.achieved ? '🏆' : '📝'} - $${g.finalAmount.toFixed(2)} / $${g.goalAmount.toFixed(2)}\n${date}`, inline: false });
    });
    return message.reply({ embeds: [embed] });
  }

  if (content.startsWith('!add ')) {
    if (!savingsData.hasActiveGoal) return message.reply('❌ Create goal first.');
    const amount = parseFloat(content.slice(5));
    if (isNaN(amount) || amount <= 0) return message.reply('❌ Valid amount: !add 50');
    savingsData.currentAmount += amount;
    saveData();
    const stats = calculateStats();
    return message.reply({ content: `✅ Added $${amount.toFixed(2)}!`, embeds: [createStatsEmbed(stats)] });
  }

  if (content.startsWith('!set ')) {
    if (!savingsData.hasActiveGoal) return message.reply('❌ Create goal first.');
    const amount = parseFloat(content.slice(5));
    if (isNaN(amount) || amount < 0) return message.reply('❌ Valid amount: !set 500');
    savingsData.currentAmount = amount;
    saveData();
    const stats = calculateStats();
    return message.reply({ content: `✅ Set to $${amount.toFixed(2)}!`, embeds: [createStatsEmbed(stats)] });
  }

  if (content.startsWith('!months ')) {
    if (!savingsData.hasActiveGoal) return message.reply('❌ Create goal first.');
    const months = parseInt(content.slice(8));
    if (isNaN(months) || months <= 0) return message.reply('❌ Valid: !months 12');
    savingsData.months = months;
    savingsData.startDate = Date.now();
    saveData();
    const stats = calculateStats();
    return message.reply({ content: `✅ Updated to ${months} months!`, embeds: [createStatsEmbed(stats)] });
  }

  if (content === '!stats' || content === '!status') {
    if (!savingsData.hasActiveGoal) return message.reply('❌ No active goal.');
    const stats = calculateStats();
    return message.reply({ embeds: [createStatsEmbed(stats)] });
  }

  if (content === '!reset') {
    if (!savingsData.hasActiveGoal) return message.reply('❌ No active goal.');
    savingsData.currentAmount = 0;
    savingsData.startDate = Date.now();
    saveData();
    const stats = calculateStats();
    return message.reply({ content: '✅ Reset to $0!', embeds: [createStatsEmbed(stats)] });
  }

  if (content === '!help' || content === '!commands') {
    const embed = new EmbedBuilder()
      .setTitle('📚 Commands')
      .setColor(0x344703)
      .addFields(
        { name: '🎯 Goals', value: '!newgoal <amt> <mo> <name>\n!deletegoal\n!complete\n!goals', inline: false },
        { name: '💰 Savings', value: '!add <amt>\n!set <amt>\n<number> (quick add)', inline: false },
        { name: '⚙️ Settings', value: '!months <num>\n!reset\n!reminder on/off/<hours>', inline: false },
        { name: '📊 Info', value: '!stats\n!help', inline: false }
      );
    return message.reply({ embeds: [embed] });
  }

  if (content.startsWith('!reminder ')) {
    const arg = content.slice(10);
    if (arg === 'on') {
      CONFIG.REMINDER_ENABLED = true;
      return message.reply('✅ Reminders on!');
    } if (arg === 'off') {
      CONFIG.REMINDER_ENABLED = false;
      return message.reply('🔕 Reminders off!');
    }
    const hours = parseInt(arg);
    if (!isNaN(hours) && hours > 0 && hours <= 24) {
      CONFIG.REMINDER_INTERVAL_HOURS = hours;
      return message.reply(`✅ Interval set to ${hours} hours! Restart bot to apply.`);
    }
    return message.reply('❌ Use: !reminder on/off/<1-24>');
  }

  // Quick add
  const amount = parseFloat(content);
  if (!isNaN(amount) && amount > 0) {
    if (!savingsData.hasActiveGoal) return message.reply('❌ Create goal first.');
    savingsData.currentAmount += amount;
    saveData();
    const stats = calculateStats();
    return message.reply({ content: `✅ Added $${amount.toFixed(2)}!`, embeds: [createStatsEmbed(stats)] });
  }
});

// Error handling
client.on('error', console.error);
process.on('unhandledRejection', console.error);

// Login
client.login(CONFIG.BOT_TOKEN).catch((error) => {
  console.error('Login failed:', error);
  process.exit(1);
});