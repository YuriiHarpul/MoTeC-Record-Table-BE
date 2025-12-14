
import sys
import os
import pandas as pd
import numpy as np

# Add lib to path so we can import ldparser
sys.path.append(os.path.join(os.path.dirname(__file__), '../lib/ldparser'))
try:
    from ldparser import ldData
except ImportError:
    # helper for when running from different cwd
    sys.path.append(os.path.join(os.getcwd(), 'lib/ldparser'))
    from ldparser import ldData

def convert(input_path, output_path):
    sys.stderr.write(f"Converting {input_path} to {output_path}...\n")
    if not os.path.exists(input_path):
        sys.stderr.write(f"Error: File {input_path} not found\n")
        sys.exit(1)

    try:
        data = ldData.fromfile(input_path)
    except Exception as e:
        sys.stderr.write(f"Error parsing file: {e}\n")
        sys.exit(1)
    
    # Filter out empty channels and ensure freq > 0
    valid_channels = []
    for chan in data.channs:
        if len(chan.data) > 0 and chan.freq > 0:
            valid_channels.append(chan)

    if not valid_channels:
        sys.stderr.write("No valid data found in Motec file\n")
        sys.exit(1)

    # Base dataframe with all data
    dfs = []
    for chan in valid_channels:
        duration = len(chan.data) / chan.freq
        time = np.linspace(0, duration, len(chan.data), endpoint=False)
        time = np.round(time, 6)
        series = pd.Series(data=chan.data, index=time, name=chan.name)
        dfs.append(series)

    df = pd.concat(dfs, axis=1)
    df.sort_index(inplace=True)
    df.index.name = 'Time'
    df.fillna(method='ffill', inplace=True)
    df.fillna(method='bfill', inplace=True)

    # Metadata collection
    metadata = {
        'driver': data.head.driver if data.head else 'Unknown',
        'vehicle': data.head.vehicleid if data.head else 'Unknown',
        'venue': data.head.venue if data.head else 'Unknown',
        'date': str(data.head.datetime) if data.head else 'Unknown',
        'comment': data.head.short_comment if data.head else '',
        'event': data.head.event.name if data.head and data.head.event else '',
        'session': data.head.event.session if data.head and data.head.event else ''
    }

    laps_info = []

    # --- Lap Analysis ---
    # Try to find a 'Lap Number' or 'Beacon' channel to split laps
    lap_col = None
    possible_names = ['Lap Number', 'Lap_Number', 'Lap', 'Beacon']
    for col in df.columns:
        if col in possible_names:
            lap_col = col
            break
    
    real_laps = []
    if lap_col:
        df['LapInt'] = df[lap_col].round().astype(int)
        
        for lap_num, lap_data in df.groupby('LapInt'):
            if lap_num < 0: continue 
            
            start_time = lap_data.index.min()
            end_time = lap_data.index.max()
            duration = end_time - start_time
            
            if duration < 1.0: continue 
            
            real_laps.append({
                'lap_num': int(lap_num),
                'time': float(duration),
                'data': lap_data
            })
            
            laps_info.append({
                'lap_num': int(lap_num),
                'time': float(duration)
            })
    else:
        # Single lap fallback
        sys.stderr.write("Warning: No Lap Number channel found. Treating as single lap.\n")
        duration = df.index.max() - df.index.min()
        laps_info.append({
             'lap_num': 1,
             'time': float(duration)
        })
        real_laps.append({
             'lap_num': 1,
             'time': float(duration),
             'data': df
        })

    # JSON Output mode
    if output_path == 'metadata_only':
        import json
        result = {
            'metadata': metadata,
            'laps_info': laps_info,
            'fastest_lap': min(laps_info, key=lambda x: x['time']) if laps_info else None
        }
        print(json.dumps(result))
        sys.exit(0)

    # Save CSVs if not metadata only
    if real_laps:
        fastest_lap = min(real_laps, key=lambda x: x['time'])
        sys.stderr.write(f"Fastest Lap: {fastest_lap['lap_num']} time: {fastest_lap['time']:.3f}s\n")
        
        fastest_lap_path = output_path.replace('.csv', '_fastest.csv')
        save_csv(fastest_lap['data'], fastest_lap_path, data.head, 
                 extra_meta=[f"Lap Number: {fastest_lap['lap_num']}", f"Lap Time: {fastest_lap['time']:.3f}"])

    save_csv(df, output_path, data.head, extra_meta=["Type: Full Session"])


def save_csv(df, path, head, extra_meta=[]):
    try:
        with open(path, 'w', encoding='utf-8') as f:
            if head:
                f.write(f"# Driver: {head.driver}\n")
                f.write(f"# Vehicle: {head.vehicleid}\n")
                f.write(f"# Venue: {head.venue}\n")
                f.write(f"# Date: {head.datetime}\n")
                f.write(f"# Comment: {head.short_comment}\n")
                if head.event:
                     f.write(f"# Event: {head.event.name}\n")
                     f.write(f"# Session: {head.event.session}\n")
            
            for meta in extra_meta:
                 f.write(f"# {meta}\n")
                 
            f.write("# ------------------------------------------------------------\n")
            df.to_csv(f)
        sys.stderr.write(f"Success: Created {path}\n")
    except Exception as e:
        sys.stderr.write(f"Error writing CSV {path}: {e}\n")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.stderr.write("Usage: python3 convert_motec.py <input.ld> <output.csv>\n")
        sys.exit(1)
        
    convert(sys.argv[1], sys.argv[2])
