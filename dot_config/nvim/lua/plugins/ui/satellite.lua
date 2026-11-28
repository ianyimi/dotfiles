return {
  "lewis6991/satellite.nvim",
  event = "VeryLazy",
  opts = {
    -- Draw only the focused window. With `false`, satellite renders for EVERY
    -- window, and `handlers.render` spawns an async coroutine per handler per
    -- window whose every step costs a `vim.schedule`. Profiled with `false`:
    -- 3455 scheduled callbacks from satellite/async.lua averaging 8.4ms, about
    -- 31s of main-loop callback time in a 62s session (~88% of all scheduled
    -- work). That is the residual half-second on oil/telescope actions.
    current_only = true,
    winblend = 50,
    zindex = 40,
    excluded_filetypes = { "oil" },
    width = 2,
    handlers = {
      cursor = {
        enable = true,
        -- Supports any number of symbols
        symbols = { "⎺", "⎻", "⎼", "⎽" },
        -- symbols = { '⎻', '⎼' }
        -- Highlights:
        -- - SatelliteCursor (default links to NonText
      },
      search = {
        enable = true,
        -- Highlights:
        -- - SatelliteSearch (default links to Search)
        -- - SatelliteSearchCurrent (default links to SearchCurrent)
      },
      diagnostic = {
        enable = true,
        signs = { "-", "=", "≡" },
        min_severity = vim.diagnostic.severity.HINT,
        -- Highlights:
        -- - SatelliteDiagnosticError (default links to DiagnosticError)
        -- - SatelliteDiagnosticWarn (default links to DiagnosticWarn)
        -- - SatelliteDiagnosticInfo (default links to DiagnosticInfo)
        -- - SatelliteDiagnosticHint (default links to DiagnosticHint)
      },
      gitsigns = {
        -- Enabled with the marks cache installed in `config` below. Uncached,
        -- `handler.update` (satellite/handlers/gitsigns.lua:55-96) re-ran
        -- `gitsigns.get_hunks` on every render tick (CursorMoved, WinScrolled,
        -- BufEnter), which regressed Oil first-open (>5s) and Telescope on
        -- 2026-09-22. If a stall reappears (:PerfStart / :PerfReport), set
        -- this back to false -- the gutter signs carry the same hunk info.
        enable = true,
        signs = { -- can only be a single character (multibyte is okay)
          add = "│",
          change = "│",
          delete = "-",
        },
        -- Highlights:
        -- SatelliteGitSignsAdd (default links to GitSignsAdd)
        -- SatelliteGitSignsChange (default links to GitSignsChange)
        -- SatelliteGitSignsDelete (default links to GitSignsDelete)
      },
      marks = {
        enable = true,
        show_builtins = false, -- shows the builtin marks like [ ] < >
        key = "m",
        -- Highlights:
        -- SatelliteMark (default links to Normal)
      },
      quickfix = {
        signs = { "-", "=", "≡" },
        -- Highlights:
        -- SatelliteQuickfix (default links to WarningMsg)
      },
    },
  },
  config = function(_, opts)
    local ok_sat, sat = pcall(require, "satellite")
    if ok_sat then pcall(sat.setup, opts) end

    -- Guard Satellite render to avoid rare out-of-bounds crashes
    local ok_view, view = pcall(require, "satellite.view")
    if ok_view and type(view.render) == "function" then
      local orig_render = view.render
      view.render = function(...)
        local ok, res = pcall(orig_render, ...)
        if ok then return res end
        -- Suppress sporadic errors; try again on next event
      end
    end

    -- Clamp util indices to valid line ranges defensively.
    --
    -- The previous version pre-clamped `row` with nvim_win_get_buf +
    -- nvim_buf_line_count on EVERY call. satellite invokes this inside per-hunk
    -- and per-line loops, so that added two API calls per iteration on a hot
    -- path. The pcall alone gives identical crash protection for free: an
    -- out-of-range row raises, we swallow it and report no virtual lines.
    local ok_util, util = pcall(require, "satellite.util")
    if ok_util and type(util.virtual_line_count) == "function" then
      local orig_vlc = util.virtual_line_count
      util.virtual_line_count = function(...)
        local ok1, res = pcall(orig_vlc, ...)
        return ok1 and res or 0
      end
    end

    -- Memoize the gitsigns handler's marks. Hunks only change when gitsigns
    -- recomputes, and gitsigns announces that with `User GitSignsUpdate`
    -- (already debounced inside gitsigns). Every other render trigger --
    -- cursor moves, scrolling, entering a window -- reuses the cached marks.
    -- Scoped to satellite's handler, NOT a global `gitsigns.get_hunks`
    -- override, so lualine/hunk navigation keep live data. The key carries
    -- window height and line count because `row_to_barpos` depends on them.
    local ok_gs = pcall(require, "satellite.handlers.gitsigns")
    local ok_h, handlers = pcall(require, "satellite.handlers")
    if ok_gs and ok_h then
      for _, h in ipairs(handlers.handlers) do
        if h.name == "gitsigns" then
          local api = vim.api
          local orig_update = h.update
          local gen = {} ---@type table<integer, integer> bufnr -> generation
          local global_gen = 0
          local cache = {} ---@type table<integer, {key: string, marks: table}> winid -> entry

          h.update = function(bufnr, winid)
            local key = table.concat({
              bufnr,
              global_gen,
              gen[bufnr] or 0,
              api.nvim_win_get_height(winid),
              api.nvim_buf_line_count(bufnr),
            }, ":")
            local entry = cache[winid]
            if entry and entry.key == key then return entry.marks end

            local marks = orig_update(bufnr, winid)
            -- Don't cache results computed before gitsigns loaded, or cut
            -- short because the window switched buffers mid-computation.
            if package.loaded.gitsigns
              and api.nvim_win_is_valid(winid)
              and api.nvim_win_get_buf(winid) == bufnr
            then
              cache[winid] = { key = key, marks = marks }
            end
            return marks
          end

          local group = api.nvim_create_augroup("satellite_gitsigns_cache", { clear = true })
          api.nvim_create_autocmd("User", {
            group = group,
            pattern = "GitSignsUpdate",
            callback = function(ev)
              -- gitsigns/status.lua sends data.buffer; gitsigns.lua:85,135
              -- fire without data, meaning "anything may have changed".
              local buf = ev.data and ev.data.buffer
              if buf then
                gen[buf] = (gen[buf] or 0) + 1
              else
                global_gen = global_gen + 1
              end
            end,
          })
          api.nvim_create_autocmd("WinClosed", {
            group = group,
            callback = function(ev) cache[tonumber(ev.match)] = nil end,
          })
          api.nvim_create_autocmd("BufWipeout", {
            group = group,
            callback = function(ev) gen[ev.buf] = nil end,
          })
          break
        end
      end
    end
  end,
}

