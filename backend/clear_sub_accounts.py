"""
Clear all JSON data in subAdmin_data and subUsers_data files.
Preserves file structure but empties the content.
"""
import os
import json

basedir = os.path.dirname(os.path.abspath(__file__))

def empty_json_files(directory):
    """Empty all JSON files in a directory"""
    if not os.path.exists(directory):
        print(f"Directory not found: {directory}")
        return
    
    count = 0
    for filename in os.listdir(directory):
        if filename.endswith('.json'):
            filepath = os.path.join(directory, filename)
            
            # Skip _TEMPLATE_ directory
            if filename == '_TEMPLATE_':
                continue
            
            try:
                # Read to determine type
                with open(filepath, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                
                # Empty based on type
                if isinstance(data, list):
                    empty_data = []
                elif isinstance(data, dict):
                    empty_data = {}
                else:
                    empty_data = data
                
                # Write empty data
                with open(filepath, 'w', encoding='utf-8') as f:
                    json.dump(empty_data, f, indent=4)
                
                count += 1
                print(f"✅ Emptied: {filename}")
                
            except Exception as e:
                print(f"❌ Error processing {filename}: {e}")
    
    print(f"\n📊 Total files emptied: {count}")

if __name__ == '__main__':
    print("=" * 60)
    print("EMPTYING subAdmin_data FILES")
    print("=" * 60)
    empty_json_files(os.path.join(basedir, 'subAdmin_data'))
    
    print("\n" + "=" * 60)
    print("EMPTYING subUsers_data FILES")
    print("=" * 60)
    empty_json_files(os.path.join(basedir, 'subUsers_data'))
    
    print("\n" + "=" * 60)
    print("✅ DONE! All files emptied.")
    print("=" * 60)
